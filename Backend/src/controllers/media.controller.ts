import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import type { RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { ImageVariantKind } from "../generated/prisma/enums.js";
import { imageMime, type ImageFormat } from "../lib/image-format.js";
import type { MediaStorage, StoredMedia } from "../lib/media-storage.js";
import { adminMediaParams, mediaParams } from "../schemas/media.schema.js";
import { AppError } from "../utils/app-error.js";
import { publishedProject } from "../services/projects.service.js";

const mediaMissing = new AppError(404, "MEDIA_NOT_FOUND", "Arquivo de mídia não encontrado.");

function isImageFormat(format: unknown): format is ImageFormat {
  return typeof format === "string" && Object.hasOwn(imageMime, format);
}

export function serveMedia(prisma: PrismaClient, storage: MediaStorage, admin: boolean): RequestHandler {
  return async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    const params = (admin ? adminMediaParams : mediaParams).safeParse(request.params);
    if (!params.success) throw mediaMissing;
    const { imageId, variant } = params.data;

    const file = variant === "original"
      ? await prisma.projectImage.findUnique({
        where: { id: imageId }, select: { originalStorageKey: true, originalFormat: true, originalSizeBytes: true },
      }).then((image) => image && ({
        storageKey: image.originalStorageKey, format: image.originalFormat, sizeBytes: image.originalSizeBytes,
      }))
      : await prisma.projectImageVariant.findUnique({
        where: {
          imageId_kind_format: { imageId, kind: variant.toUpperCase() as ImageVariantKind, format: "webp" },
          image: admin ? undefined : { project: publishedProject },
        },
        select: { storageKey: true, format: true, sizeBytes: true },
      });

    if (!file?.storageKey || !isImageFormat(file.format) || (variant !== "original" && file.format !== "webp")) {
      throw mediaMissing;
    }

    let stored: StoredMedia | undefined;
    try {
      stored = await storage.read(file.storageKey);
    } catch {
      throw new AppError(500, "MEDIA_STORAGE_ERROR", "Não foi possível abrir o arquivo de mídia.");
    }
    if (!stored) throw mediaMissing;
    if (stored.size !== file.sizeBytes) {
      stored.stream.destroy();
      throw new AppError(500, "MEDIA_STORAGE_ERROR", "O arquivo de mídia está inconsistente.");
    }

    if (admin) {
      response.setHeader("Cross-Origin-Resource-Policy", "same-site");
    } else {
      response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      response.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
      const hash = createHash("sha256").update(file.storageKey).digest("base64url");
      response.setHeader("ETag", '"' + hash + '"');
      if (request.fresh) {
        stored.stream.destroy();
        response.status(304).end();
        return;
      }
    }

    if (variant === "original") response.attachment(imageId + "." + file.format);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", imageMime[file.format]);
    response.setHeader("Content-Length", stored.size);
    if (request.method === "HEAD") {
      stored.stream.destroy();
      response.end();
      return;
    }

    try {
      await pipeline(stored.stream, response);
    } catch {
      request.log.warn({ event: "media.stream_interrupted", imageId, variant }, "Transferência de mídia interrompida");
      if (!response.destroyed) response.destroy();
    }
  };
}
