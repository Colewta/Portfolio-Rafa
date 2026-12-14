import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Request, Response } from "express";
import multer from "multer";
import type { MediaConfig } from "../config/env.js";
import { imageMime } from "../lib/image-format.js";
import { fsErrorCode } from "../lib/media-storage.js";
import { AppError } from "../utils/app-error.js";

const validMime = new Set<string>(Object.values(imageMime));

function asUploadError(error: unknown, signal: AbortSignal) {
  if (error instanceof AppError) return error;
  if (signal.aborted) return new AppError(400, "REQUEST_ABORTED", "O envio das imagens foi interrompido.");
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") return new AppError(413, "IMAGE_FILE_TOO_LARGE", "Um arquivo excede o limite individual.");
    if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE" && error.field === "files") {
      return new AppError(413, "IMAGE_FILE_COUNT_LIMIT", "O lote possui arquivos demais.");
    }
    if (error.code === "LIMIT_FIELD_VALUE" || error.code === "LIMIT_PART_COUNT" || error.code === "LIMIT_FIELD_COUNT") {
      return new AppError(413, "MULTIPART_LIMIT", "O formulário excede o limite de metadados.");
    }
  }
  if (fsErrorCode(error)) return new AppError(500, "MEDIA_STORAGE_ERROR", "Não foi possível gravar o arquivo temporário.");
  return new AppError(400, "INVALID_MULTIPART", "Envie arquivos e metadados multipart válidos.");
}

export async function receiveImages(
  request: Request<unknown, unknown, unknown, unknown>,
  response: Response,
  directory: string,
  config: MediaConfig,
  signal: AbortSignal,
) {
  let total = 0;
  const pending: Promise<void>[] = [];
  const storage: multer.StorageEngine = {
    _handleFile(_request, file, callback) {
      const filename = "upload-" + randomUUID();
      const path = join(directory, filename);
      let size = 0;
      const meter = new Transform({
        transform(chunk: Buffer, _encoding, next) {
          size += chunk.length;
          total += chunk.length;
          if (size > config.maxFileBytes) {
            next(new AppError(413, "IMAGE_FILE_TOO_LARGE", "Um arquivo excede o limite individual."));
          } else if (total > config.maxTotalBytes) {
            next(new AppError(413, "IMAGE_BATCH_TOO_LARGE", "O conjunto de arquivos excede o limite do lote."));
          } else {
            next(null, chunk);
          }
        },
      });

      pending.push(pipeline(file.stream, meter, createWriteStream(path, { flags: "wx", mode: 0o600 }), { signal })
        .then(() => callback(null, { filename, path, size }), (error: unknown) => callback(error)));
    },
    _removeFile(_request, file, callback) {
      void rm(file.path, { force: true }).then(() => callback(null), (error: Error) => callback(error));
    },
  };

  const upload = multer({
    storage,
    limits: { fileSize: config.maxFileBytes + 1, files: config.maxFiles, fields: 1, fieldSize: 16 * 1024,
      fieldNameSize: 32, parts: config.maxFiles + 2 },
    fileFilter(_request, file, callback) {
      if (!validMime.has(file.mimetype)) {
        return callback(new AppError(415, "IMAGE_FORMAT_NOT_ALLOWED", "Envie somente JPEG, PNG ou WebP estático."));
      }
      callback(null, true);
    },
  }).array("files", config.maxFiles);

  try {
    await new Promise<void>((resolve, reject) => {
      upload(request as Request, response, (error?: unknown) => error ? reject(error) : resolve());
    });
  } catch (error) {
    throw asUploadError(error, signal);
  } finally {
    await Promise.allSettled(pending);
  }

  if (!Array.isArray(request.files) || request.files.length === 0) {
    throw new AppError(400, "IMAGE_FILES_REQUIRED", "Inclua pelo menos um arquivo no campo files.");
  }
  return request.files;
}
