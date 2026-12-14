import { join } from "node:path";
import sharp, { type Metadata } from "sharp";
import type { MediaConfig } from "../config/env.js";
import { ImageProcessingProfile, ImageVariantKind, ProjectImageType } from "../generated/prisma/enums.js";
import { AppError } from "../utils/app-error.js";
import { animatedImage, detectImage } from "./image-format.js";

const variants = [
  { kind: ImageVariantKind.THUMBNAIL, maxSide: 480, quality: 82 },
  { kind: ImageVariantKind.MEDIUM, maxSide: 1280, quality: 86 },
  { kind: ImageVariantKind.LARGE, maxSide: 2560, quality: 90 },
] as const;
const technicalTypes = new Set<ProjectImageType>([
  ProjectImageType.PLAN, ProjectImageType.SECTION, ProjectImageType.ELEVATION, ProjectImageType.DIAGRAM,
]);

sharp.concurrency(1);
sharp.cache({ memory: 32, files: 0, items: 32 });

function pixelLimit() {
  return new AppError(413, "IMAGE_PIXEL_LIMIT", "A imagem excede o limite de dimensões ou pixels.");
}

export async function inspectImage(file: Express.Multer.File, config: MediaConfig) {
  const originalFormat = await detectImage(file.path, file.mimetype);
  const inputOptions = { limitInputPixels: config.maxPixels, failOn: "warning", sequentialRead: true } as const;
  let metadata: Metadata;
  try {
    metadata = await sharp(file.path, inputOptions).metadata();
  } catch (error) {
    if (error instanceof Error && /pixel limit/i.test(error.message)) throw pixelLimit();
    throw new AppError(400, "IMAGE_CORRUPT", "A imagem não pôde ser decodificada.");
  }

  if (metadata.format !== originalFormat || !metadata.width || !metadata.height) {
    throw new AppError(400, "IMAGE_CORRUPT", "O formato ou as dimensões da imagem são inválidos.");
  }
  if ((metadata.pages ?? 1) > 1) throw animatedImage();
  if (metadata.width > config.maxDimension || metadata.height > config.maxDimension ||
    metadata.width * metadata.height > config.maxPixels) throw pixelLimit();

  return {
    file,
    originalFormat,
    width: metadata.autoOrient.width,
    height: metadata.autoOrient.height,
    inputOptions,
  };
}

export async function processImage(
  image: Awaited<ReturnType<typeof inspectImage>>,
  stagePath: string,
  imageId: string,
  type: ProjectImageType,
  signal: AbortSignal,
) {
  const { file, inputOptions } = image;
  const processingProfile = technicalTypes.has(type) ? ImageProcessingProfile.TECHNICAL : ImageProcessingProfile.VISUAL;
  const outputs = [];
  for (const { kind, maxSide, quality } of variants) {
    signal.throwIfAborted();
    const path = join(stagePath, "variant-" + imageId + "-" + kind.toLowerCase() + ".webp");
    try {
      const info = await sharp(file.path, inputOptions).autoOrient().toColourspace("srgb")
        .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
        .webp({ quality, lossless: processingProfile === ImageProcessingProfile.TECHNICAL, effort: 4 })
        .toFile(path);
      outputs.push({ kind, format: "webp", width: info.width, height: info.height, sizeBytes: info.size, path });
    } catch (error) {
      if (error instanceof Error && /(?:corrupt|truncated|vipsjpeg|libspng|libpng|webp.*(?:decode|invalid))/i.test(error.message)) {
        throw new AppError(400, "IMAGE_CORRUPT", "A imagem não pôde ser decodificada integralmente.");
      }
      throw new AppError(500, "IMAGE_PROCESSING_ERROR", "Não foi possível processar a imagem.");
    }
  }

  return {
    originalFormat: image.originalFormat,
    originalSizeBytes: file.size,
    processingProfile,
    width: image.width,
    height: image.height,
    outputs,
  };
}
