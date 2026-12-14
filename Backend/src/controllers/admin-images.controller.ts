import { rateLimit } from "express-rate-limit";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { MediaRuntime } from "../lib/media-storage.js";
import type { AdminHandler } from "../middlewares/auth.js";
import { receiveImages } from "../middlewares/image-upload.js";
import { parseInput } from "../middlewares/validate.js";
import { reorderSchema } from "../schemas/admin-content.schema.js";
import {
  batchMetadataSchema, coverSchema, multipartFieldsSchema, projectImageParams, projectImagesParams, updateImageSchema,
} from "../schemas/media.schema.js";
import { saveImageBatch } from "../services/image-batch.service.js";
import {
  clearProjectCover, deleteProjectImage, getProjectImage, listProjectImages, reorderProjectImages,
  requireImageProject, setProjectCover, updateProjectImage,
} from "../services/project-images.service.js";
import { AppError } from "../utils/app-error.js";

const invalidParams = "Os identificadores de projeto ou imagem são inválidos.";
const tooManyUploads = new AppError(429, "IMAGE_UPLOAD_LIMIT", "Limite de uploads atingido. Tente novamente mais tarde.");

export function adminImagesControllers(prisma: PrismaClient, { config, storage }: MediaRuntime) {
  let inFlight = 0;
  const limitUploads = rateLimit({
    windowMs: 60_000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator(_request, response) {
      return String(response.locals.admin.id);
    },
    handler(request, _response, next) {
      request.log.warn({ event: "admin.media.upload_rejected", errorCode: tooManyUploads.code }, "Limite de uploads atingido");
      next(tooManyUploads);
    },
  });

  const upload: AdminHandler = async (request, response) => {
    const { projectId } = parseInput(projectImagesParams, request.params, invalidParams);
    const logger = request.log.child({ adminId: response.locals.admin.id, projectId });
    const abort = new AbortController();
    const aborted = () => abort.abort();
    const closed = () => { if (!response.writableEnded) abort.abort(); };
    let stage: Awaited<ReturnType<typeof storage.startStage>> | undefined;
    let slot = false;
    let data: Awaited<ReturnType<typeof saveImageBatch>> | undefined;

    request.once("aborted", aborted);
    response.once("close", closed);
    try {
      if (!request.is("multipart/form-data") || ![undefined, "identity"].includes(request.get("Content-Encoding"))) {
        throw new AppError(415, "MULTIPART_REQUIRED", "Envie um formulário multipart/form-data sem compressão HTTP.");
      }
      if (Number(request.get("Content-Length")) > config.maxTotalBytes + 256 * 1024) {
        throw new AppError(413, "IMAGE_BATCH_TOO_LARGE", "O conjunto de arquivos excede o limite do lote.");
      }
      await requireImageProject(prisma, projectId);
      abort.signal.throwIfAborted();
      if (inFlight >= config.concurrency) {
        response.setHeader("Retry-After", "10");
        throw new AppError(429, "IMAGE_PROCESSING_BUSY", "O processamento está ocupado. Tente novamente.");
      }
      inFlight += 1;
      slot = true;

      try {
        stage = await storage.startStage(config);
      } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError(500, "MEDIA_STORAGE_ERROR", "Não foi possível preparar o armazenamento temporário.");
      }

      const files = await receiveImages(request, response, stage.path, config, abort.signal);
      const field = parseInput(multipartFieldsSchema, request.body, "Envie o campo metadata com os metadados do lote.");
      let parsed: unknown;
      try {
        parsed = JSON.parse(field.metadata);
      } catch {
        throw new AppError(400, "VALIDATION_ERROR", "O campo metadata deve conter um array JSON.");
      }
      const metadata = parseInput(batchMetadataSchema, parsed, "Os metadados das imagens são inválidos.");
      if (metadata.length !== files.length) {
        throw new AppError(400, "IMAGE_METADATA_MISMATCH", "Informe um conjunto de metadados por arquivo.");
      }

      data = await saveImageBatch(prisma, storage, config, { projectId, stage, files, metadata, signal: abort.signal }, logger);
      logger.info({ event: "admin.media.upload", imageIds: data.map(({ id }) => id) }, "Upload de imagens concluído");
    } catch (error) {
      const errorCode = error instanceof AppError ? error.code : "INTERNAL_ERROR";
      logger.warn({ event: "admin.media.upload_rejected", errorCode }, "Upload de imagens rejeitado");
      if (!response.destroyed) throw error;
    } finally {
      request.off("aborted", aborted);
      response.off("close", closed);
      try {
        if (stage) await storage.removeStage(stage.id);
      } catch {
        logger.warn({ event: "admin.media.cleanup_failed" }, "Limpeza temporária pendente");
      } finally {
        if (slot) inFlight -= 1;
      }
    }
    if (data && !response.destroyed) response.status(201).json({ data });
  };

  const list: AdminHandler = async (request, response) => {
    const { projectId } = parseInput(projectImagesParams, request.params, invalidParams);
    response.json({ data: await listProjectImages(prisma, projectId) });
  };

  const detail: AdminHandler = async (request, response) => {
    const { projectId, imageId } = parseInput(projectImageParams, request.params, invalidParams);
    response.json({ data: await getProjectImage(prisma, projectId, imageId) });
  };

  const update: AdminHandler = async (request, response) => {
    const { projectId, imageId } = parseInput(projectImageParams, request.params, invalidParams);
    const input = parseInput(updateImageSchema, request.body, "As alterações da imagem são inválidas.");
    const data = await updateProjectImage(prisma, projectId, imageId, input);
    request.log.info({ event: "admin.media.update", projectId, imageId, adminId: response.locals.admin.id }, "Imagem atualizada");
    response.json({ data });
  };

  const remove: AdminHandler = async (request, response) => {
    const { projectId, imageId } = parseInput(projectImageParams, request.params, invalidParams);
    const logger = request.log.child({ projectId, imageId, adminId: response.locals.admin.id });
    await deleteProjectImage(prisma, storage, projectId, imageId, logger);
    logger.info({ event: "admin.media.delete" }, "Imagem removida");
    response.status(204).end();
  };

  const reorder: AdminHandler = async (request, response) => {
    const { projectId } = parseInput(projectImagesParams, request.params, invalidParams);
    const { items } = parseInput(reorderSchema, request.body, "A ordenação das imagens é inválida.");
    await reorderProjectImages(prisma, projectId, items);
    request.log.info({ event: "admin.media.reorder", projectId, adminId: response.locals.admin.id, count: items.length },
      "Galeria reordenada");
    response.status(204).end();
  };

  const setCover: AdminHandler = async (request, response) => {
    const { projectId } = parseInput(projectImagesParams, request.params, invalidParams);
    const { imageId } = parseInput(coverSchema, request.body, "Informe o identificador da imagem de capa.");
    const data = await setProjectCover(prisma, projectId, imageId);
    request.log.info({ event: "admin.media.cover_set", projectId, imageId, adminId: response.locals.admin.id }, "Capa selecionada");
    response.json({ data });
  };

  const clearCover: AdminHandler = async (request, response) => {
    const { projectId } = parseInput(projectImagesParams, request.params, invalidParams);
    await clearProjectCover(prisma, projectId);
    request.log.info({ event: "admin.media.cover_cleared", projectId, adminId: response.locals.admin.id }, "Capa removida");
    response.status(204).end();
  };

  return { limitUploads, upload, list, detail, update, remove, reorder, setCover, clearCover };
}
