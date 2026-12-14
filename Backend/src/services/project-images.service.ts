import type { Logger } from "pino";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { MediaStorage } from "../lib/media-storage.js";
import type { ReorderItems } from "../schemas/admin-content.schema.js";
import type { UpdateImageInput } from "../schemas/media.schema.js";
import { AppError } from "../utils/app-error.js";
import { adminWrite } from "./admin-content-write.js";
import { adminImage, adminImageFields } from "./media-view.js";
import { galleryOrder } from "./project-query.js";

const projectNotFound = new AppError(404, "PROJECT_NOT_FOUND", "Projeto não encontrado.");
const imageNotFound = new AppError(404, "IMAGE_NOT_FOUND", "Imagem não encontrada neste projeto.");

export async function requireImageProject(prisma: Pick<PrismaClient, "project">, projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) throw projectNotFound;
}

export async function listProjectImages(prisma: PrismaClient, projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId }, select: { images: { orderBy: galleryOrder, select: adminImageFields } },
  });
  if (!project) throw projectNotFound;
  return project.images.map(adminImage);
}

export async function getProjectImage(prisma: PrismaClient, projectId: string, id: string) {
  const image = await prisma.projectImage.findUnique({ where: { id, projectId }, select: adminImageFields });
  if (!image) throw imageNotFound;
  return adminImage(image);
}

export async function updateProjectImage(prisma: PrismaClient, projectId: string, id: string, input: UpdateImageInput) {
  const { alt, caption, type, sortOrder } = input;
  const updated = await adminWrite(() => prisma.projectImage.update({
    where: { id, projectId }, data: { alt, caption, type, sortOrder }, select: adminImageFields,
  }), { P2025: imageNotFound });
  return adminImage(updated);
}

export async function reorderProjectImages(prisma: PrismaClient, projectId: string, items: ReorderItems) {
  await adminWrite(() => prisma.$transaction(async (transaction) => {
    await requireImageProject(transaction, projectId);
    for (const { id, sortOrder } of items) {
      await transaction.projectImage.update({ where: { id, projectId }, data: { sortOrder }, select: { id: true } });
    }
  }), { P2025: imageNotFound });
}

export async function setProjectCover(prisma: PrismaClient, projectId: string, imageId: string) {
  const image = await adminWrite(() => prisma.$transaction(async (transaction) => {
    await requireImageProject(transaction, projectId);
    const image = await transaction.projectImage.findUnique({ where: { id: imageId, projectId }, select: adminImageFields });
    if (!image) throw imageNotFound;
    if (image.isCover) return image;

    await transaction.projectImage.updateMany({ where: { projectId, isCover: true }, data: { isCover: false } });
    return transaction.projectImage.update({
      where: { id: imageId, projectId }, data: { isCover: true }, select: adminImageFields,
    });
  }), {
    P2025: imageNotFound,
    P2002: new AppError(409, "IMAGE_COVER_CONFLICT", "A capa do projeto foi alterada simultaneamente."),
  });
  return adminImage(image);
}

export async function clearProjectCover(prisma: PrismaClient, projectId: string) {
  await adminWrite(() => prisma.$transaction(async (transaction) => {
    await requireImageProject(transaction, projectId);
    await transaction.projectImage.updateMany({ where: { projectId, isCover: true }, data: { isCover: false } });
  }));
}

export async function retryMediaDeletion(prisma: PrismaClient, storage: MediaStorage, key: string) {
  await storage.delete(key);
  await prisma.mediaDeletion.deleteMany({ where: { storageKey: key } });
}

export async function deleteProjectImage(
  prisma: PrismaClient, storage: MediaStorage, projectId: string, id: string, logger: Logger,
) {
  const keys = await adminWrite(() => prisma.$transaction(async (transaction) => {
    const image = await transaction.projectImage.findUnique({
      where: { id, projectId }, select: { originalStorageKey: true, variants: { select: { storageKey: true } } },
    });
    if (!image) throw imageNotFound;
    const keys = image.variants.map(({ storageKey }) => storageKey);
    if (image.originalStorageKey) keys.push(image.originalStorageKey);

    if (keys.length) {
      await transaction.mediaDeletion.createMany({ data: keys.map((storageKey) => ({ storageKey })) });
    }
    await transaction.projectImage.delete({ where: { id, projectId }, select: { id: true } });
    return keys;
  }), { P2025: imageNotFound });

  for (const key of keys) {
    try {
      await retryMediaDeletion(prisma, storage, key);
    } catch {
      logger.warn({ event: "admin.media.cleanup_failed", imageId: id, projectId }, "Remoção física pendente");
    }
  }
}
