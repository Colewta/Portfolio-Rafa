import type { PrismaClient } from "../generated/prisma/client.js";
import type { LocalMediaStorage } from "../lib/media-storage.js";
import { retryMediaDeletion } from "./project-images.service.js";

export async function maintainMedia(
  prisma: PrismaClient,
  storage: LocalMediaStorage,
  { apply = false, ttlMs, now = Date.now() }: { apply?: boolean; ttlMs: number; now?: number },
) {
  const [images, variants, pending] = await prisma.$transaction([
    prisma.projectImage.findMany({ where: { originalStorageKey: { not: null } }, select: { originalStorageKey: true } }),
    prisma.projectImageVariant.findMany({ select: { storageKey: true } }),
    prisma.mediaDeletion.findMany({ orderBy: { createdAt: "asc" }, select: { storageKey: true } }),
  ]);

  const referenced = new Set<string>();
  for (const image of images) if (image.originalStorageKey) referenced.add(image.originalStorageKey);
  for (const variant of variants) referenced.add(variant.storageKey);
  const pendingKeys = pending.map(({ storageKey }) => storageKey);
  const known = new Set([...referenced, ...pendingKeys]);
  const cutoff = now - ttlMs;

  const report = {
    dryRun: !apply,
    missing: [] as string[],
    orphaned: [] as string[],
    abandonedStages: [] as string[],
    pending: pendingKeys,
    removed: [] as string[],
    failures: [] as string[],
  };

  for (const key of referenced) {
    try {
      if (!(await storage.stat(key))) report.missing.push(key);
    } catch {
      report.failures.push(key);
    }
  }

  for await (const key of storage.objects()) {
    if (known.has(key)) continue;
    const batchId = key.split("/")[2] ?? "";
    report.orphaned.push(key);
    if (!apply) continue;

    try {
      const info = await storage.stat(key);
      if (!info || info.mtimeMs >= cutoff || await storage.stageActive(batchId)) continue;
      // An upload may have committed after the initial inventory.
      const [original, variant, deletion] = await prisma.$transaction([
        prisma.projectImage.findUnique({ where: { originalStorageKey: key }, select: { id: true } }),
        prisma.projectImageVariant.findUnique({ where: { storageKey: key }, select: { id: true } }),
        prisma.mediaDeletion.findUnique({ where: { storageKey: key }, select: { storageKey: true } }),
      ]);
      if (original || variant || deletion) continue;
      await storage.delete(key);
      report.removed.push(key);
    } catch {
      report.failures.push(key);
    }
  }

  for (const { id, modifiedAt } of await storage.stages()) {
    if (modifiedAt >= cutoff || await storage.stageActive(id)) continue;
    report.abandonedStages.push(id);
    if (apply) {
      try {
        await storage.removeStage(id);
        report.removed.push("staging/" + id);
      } catch {
        report.failures.push("staging/" + id);
      }
    }
  }

  if (apply) {
    for (const key of pendingKeys) {
      try {
        const info = await storage.stat(key);
        if (info && (info.mtimeMs >= cutoff || await storage.stageActive(key.split("/")[2] ?? ""))) continue;
        await retryMediaDeletion(prisma, storage, key);
        report.removed.push(key);
      } catch {
        report.failures.push(key);
      }
    }
  }

  return report;
}
