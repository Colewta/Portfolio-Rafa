import { open, type FileHandle } from "node:fs/promises";
import { AppError } from "../utils/app-error.js";

export const imageMime = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
export type ImageFormat = keyof typeof imageMime;

const unsupported = () => new AppError(415, "IMAGE_FORMAT_NOT_ALLOWED", "Envie somente JPEG, PNG ou WebP estático com MIME correspondente.");
const corrupt = () => new AppError(400, "IMAGE_CORRUPT", "O arquivo de imagem está incompleto ou corrompido.");
export const animatedImage = () => new AppError(415, "ANIMATED_IMAGE_NOT_ALLOWED", "Imagens animadas ou com múltiplos quadros não são aceitas.");

async function readAt(file: FileHandle, position: number, length: number) {
  const bytes = Buffer.alloc(length);
  const { bytesRead } = await file.read(bytes, 0, length, position);
  if (bytesRead !== length) throw corrupt();
  return bytes;
}

async function validateChunks(file: FileHandle, length: number, format: "png" | "webp") {
  let offset = format === "png" ? 8 : 12;
  // Bounded even when the container declares thousands of tiny metadata chunks.
  for (let count = 0; offset < length && count < 4096; count += 1) {
    const head = await readAt(file, offset, 8);
    const tag = format === "png" ? head.toString("ascii", 4) : head.toString("ascii", 0, 4);
    const size = format === "png" ? head.readUInt32BE(0) : head.readUInt32LE(4);
    const next = offset + size + (format === "png" ? 12 : 8 + (size % 2));
    if (next > length) throw corrupt();
    if (["acTL", "fcTL", "fdAT", "ANIM", "ANMF"].includes(tag)) throw animatedImage();

    if (format === "webp" && tag === "VP8X" && size > 0) {
      const flags = await readAt(file, offset + 8, 1);
      if ((flags.readUInt8(0) & 2) !== 0) throw animatedImage();
    }
    if (format === "png" && tag === "IEND") {
      if (next !== length || size !== 0) throw corrupt();
      return;
    }
    offset = next;
  }

  if (format === "png" || offset !== length) throw corrupt();
}

async function validateJpegScans(file: FileHandle, length: number, start: number) {
  const block = Buffer.alloc(64 * 1024);
  let markerPending = false;
  let lengthBytes = 0;
  let markerLength = 0;
  let skip = 0;

  for (let position = start; position < length;) {
    const requested = Math.min(block.length, length - position);
    const { bytesRead } = await file.read(block, 0, requested, position);
    if (bytesRead !== requested) throw corrupt();
    const data = block.subarray(0, bytesRead);
    let offset = 0;

    while (offset < data.length) {
      if (skip > 0) {
        const step = Math.min(skip, data.length - offset);
        skip -= step;
        offset += step;
      } else if (lengthBytes > 0) {
        markerLength = (markerLength << 8) | data.readUInt8(offset++);
        lengthBytes -= 1;
        if (lengthBytes === 0) {
          if (markerLength < 2) throw corrupt();
          skip = markerLength - 2;
        }
      } else if (!markerPending) {
        const next = data.indexOf(0xff, offset);
        if (next === -1) break;
        offset = next + 1;
        markerPending = true;
      } else {
        const marker = data.readUInt8(offset++);
        if (marker === 0xff) continue;
        markerPending = false;
        if (marker === 0xd9) {
          if (position + offset !== length) throw corrupt();
          return;
        }
        if (marker === 0xd8) throw corrupt();
        // Stuffed bytes and restart markers have no segment length.
        if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        lengthBytes = 2;
        markerLength = 0;
      }
    }

    position += bytesRead;
  }
  throw corrupt();
}

async function validateJpeg(file: FileHandle, length: number) {
  if ((await readAt(file, length - 2, 2)).readUInt16BE(0) !== 0xffd9) throw corrupt();

  // Check the main image's marker segments before the first compressed scan.
  let offset = 2;
  for (let count = 0; count < 4096; count += 1) {
    const marker = await readAt(file, offset, 2);
    if (marker.readUInt8(0) !== 0xff) throw corrupt();
    const kind = marker.readUInt8(1);
    if (kind === 0xff) { offset += 1; continue; }
    const size = (await readAt(file, offset + 2, 2)).readUInt16BE(0);
    if (size < 2 || offset + 2 + size >= length) throw corrupt();
    if (kind === 0xda) return validateJpegScans(file, length, offset + 2 + size);
    if (kind === 0xe2 && size >= 6 && (await readAt(file, offset + 4, 4)).toString("ascii") === "MPF\0") {
      throw animatedImage();
    }
    offset += 2 + size;
  }
  throw corrupt();
}

export async function detectImage(path: string, mime: string): Promise<ImageFormat> {
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    if (size < 12) throw corrupt();
    const signature = await readAt(file, 0, 12);

    let format: ImageFormat;
    if (signature.readUInt16BE(0) === 0xffd8 && signature.readUInt8(2) === 0xff) {
      format = "jpeg";
    } else if (signature.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      format = "png";
    } else if (signature.toString("ascii", 0, 4) === "RIFF" && signature.toString("ascii", 8, 12) === "WEBP") {
      format = "webp";
      if (signature.readUInt32LE(4) + 8 !== size) throw corrupt();
    } else {
      throw unsupported();
    }

    if (imageMime[format] !== mime) throw unsupported();
    if (format === "jpeg") await validateJpeg(file, size);
    else await validateChunks(file, size, format);
    return format;
  } finally {
    await file.close();
  }
}
