import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import type { Logger } from "pino";
import type { MediaConfig } from "../config/env.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { inspectImage, processImage } from "../lib/image-processor.js";
import { fsErrorCode, mediaObjectKey, type MediaStorage } from "../lib/media-storage.js";
import type { ImageMetadataInput } from "../schemas/media.schema.js";
import { AppError } from "../utils/app-error.js";
import { adminWrite } from "./admin-content-write.js";
import { adminImage, adminImageFields, mediaUrl } from "./media-view.js";
import { requireImageProject } from "./project-images.service.js";

type BatchInput = {
  projectId: string;
  stage: { id: string; path: string };
  files: Express.Multer.File[];
  metadata: ImageMetadataInput[];
  signal: AbortSignal;
};

export async function saveImageBatch(
  prisma: PrismaClient, storage: MediaStorage, config: MediaConfig, input: BatchInput, logger: Logger,
) {
  const { projectId, stage, files, metadata, signal } = input;
  const written: string[] = [];
  const records: Omit<Prisma.ProjectImageUncheckedCreateInput, "sortOrder">[] = [];

  async function saveFile(key: string, path: string) {
    signal.throwIfAborted();
    try {
      await storage.write(key, () => createReadStream(path));
      written.push(key);
    } catch {
      throw new AppError(500, "MEDIA_STORAGE_ERROR", "Não foi possível armazenar todos os arquivos do lote.");
    }
  }

  try {
    const inspected = [];
    for (const [index, file] of files.entries()) {
      signal.throwIfAborted();
      const fields = metadata[index];
      if (!fields) throw new AppError(400, "IMAGE_METADATA_MISMATCH", "Informe um conjunto de metadados por arquivo.");
      inspected.push({ id: fields.clientId ?? randomUUID(), fields, file, input: await inspectImage(file, config) });
    }

    const prepared = [];
    for (const { id, fields, file, input } of inspected) {
      const image = await processImage(input, stage.path, id, fields.type, signal);
      prepared.push({ id, fields, file, image });
    }

    for (const { id, fields, file, image } of prepared) {
      const originalKey = mediaObjectKey(projectId, stage.id, id, "original." + image.originalFormat);
      await saveFile(originalKey, file.path);

      const variants = [];
      for (const { kind, format, width, height, sizeBytes, path } of image.outputs) {
        const storageKey = mediaObjectKey(projectId, stage.id, id, kind.toLowerCase() + ".webp");
        await saveFile(storageKey, path);
        variants.push({ kind, format, width, height, sizeBytes, storageKey });
      }

      records.push({
        id, projectId, url: mediaUrl(id, "large"), alt: fields.alt, caption: fields.caption, type: fields.type,
        width: image.width, height: image.height, originalStorageKey: originalKey, originalFormat: image.originalFormat,
        originalSizeBytes: image.originalSizeBytes, processingProfile: image.processingProfile, variants: { create: variants },
      });
    }

    signal.throwIfAborted();
    return await adminWrite(() => prisma.$transaction(async (transaction) => {
      signal.throwIfAborted();
      await requireImageProject(transaction, projectId);
      const max = await transaction.projectImage.aggregate({ where: { projectId }, _max: { sortOrder: true } });
      let order = max._max.sortOrder ?? -1;
      if (order + records.length > 2_147_483_647) {
        throw new AppError(409, "IMAGE_SORT_ORDER_LIMIT", "Reordene a galeria antes de adicionar mais imagens.");
      }

      const created = [];
      for (const record of records) {
        order += 1;
        created.push(adminImage(await transaction.projectImage.create({
          data: { ...record, sortOrder: order }, select: adminImageFields,
        })));
      }
      signal.throwIfAborted();
      return created;
    }), { P2002: new AppError(409, "IMAGE_UPLOAD_ID_CONFLICT", "O lote contém uma imagem já registrada. Consulte a galeria.") });
  } catch (error) {
    for (const key of written) {
      try {
        await storage.delete(key);
      } catch {
        logger.warn({ event: "admin.media.cleanup_failed", projectId }, "Lote com limpeza física pendente");
      }
    }
    if (fsErrorCode(error)) throw new AppError(500, "MEDIA_STORAGE_ERROR", "Não foi possível ler os arquivos temporários.");
    throw error;
  }
}
