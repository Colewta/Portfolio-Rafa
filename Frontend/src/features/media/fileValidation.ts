import { mediaLimits } from './mediaContract'

const supportedMimes = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
} as const

export const acceptedFiles = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'
type Mime = typeof supportedMimes[keyof typeof supportedMimes]
type Dimensions = { width: number; height: number }
type Validation = { message: string } | { mime: Mime; dimensions?: Dimensions }
const maximumHeaderBytes = 256 * 1024
const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10]
const animated = 'Selecione uma imagem estática, sem animação.'

function fourCC(view: DataView, offset: number) {
  return String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + offset, 4))
}

function jpegSize(view: DataView) {
  for (let start = 2; start + 8 <= view.byteLength;) {
    if (view.getUint8(start) !== 0xff) break
    const marker = view.getUint8(start + 1)
    if (marker === 0xff) { start += 1; continue }
    if (marker === 0xda || marker === 0xd9) break
    const length = view.getUint16(start + 2)
    if (length < 2) break
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8 && start + 9 <= view.byteLength) {
      return { height: view.getUint16(start + 5), width: view.getUint16(start + 7) }
    }
    start += length + 2
  }
}

function webpSize(view: DataView) {
  if (view.byteLength < 30) return undefined
  const kind = fourCC(view, 12)
  const size24 = (offset: number) => 1 + view.getUint16(offset, true) + view.getUint8(offset + 2) * 65_536
  if (kind === 'VP8X') return { width: size24(24), height: size24(27) }
  if (kind === 'VP8L' && view.getUint8(20) === 0x2f) {
    const bits = view.getUint32(21, true)
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
  }
  if (kind === 'VP8 ' && view.getUint8(23) === 0x9d && view.getUint8(24) === 1 && view.getUint8(25) === 0x2a) {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  }
}

function readHeader(view: DataView, mime: Mime): Validation {
  const invalid = { message: 'O conteúdo do arquivo não corresponde à extensão ou está incompleto.' }
  if (view.byteLength < 12) return invalid

  let dimensions: Dimensions | undefined
  if (mime === 'image/png') {
    if (view.byteLength < 24 || !pngMagic.every((byte, index) => view.getUint8(index) === byte) ||
      fourCC(view, 12) !== 'IHDR') return invalid
    dimensions = { width: view.getUint32(16), height: view.getUint32(20) }
    for (let offset = 8; offset + 8 <= view.byteLength;) {
      const tag = fourCC(view, offset + 4)
      if (tag === 'acTL') return { message: animated }
      if (tag === 'IDAT' || tag === 'IEND') break
      offset += view.getUint32(offset) + 12
    }
  } else if (mime === 'image/webp') {
    if (fourCC(view, 0) !== 'RIFF' || fourCC(view, 8) !== 'WEBP') return invalid
    if (view.byteLength >= 21 && fourCC(view, 12) === 'VP8X' && view.getUint8(20) & 2) {
      return { message: animated }
    }
    dimensions = webpSize(view)
  } else {
    if (view.getUint16(0) !== 0xffd8 || view.getUint8(2) !== 0xff) return invalid
    dimensions = jpegSize(view)
  }

  if (dimensions) {
    const { width, height } = dimensions
    if (!width || !height) return invalid
    if (Math.max(width, height) > mediaLimits.dimension || width * height > mediaLimits.pixels) {
      return { message: 'Use imagens de até 12.000 px por dimensão e 50 megapixels.' }
    }
  }

  return { mime, dimensions }
}

export async function validateLocalFile(file: File): Promise<Validation> {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? ''
  if (!file.name.includes('.') || !Object.hasOwn(supportedMimes, extension)) {
    return { message: 'Selecione arquivos JPEG, PNG ou WebP estáticos.' }
  }
  const mime = supportedMimes[extension as keyof typeof supportedMimes]
  if (file.type && file.type !== 'application/octet-stream' && file.type !== mime) {
    return { message: 'O tipo do arquivo não corresponde à extensão.' }
  }
  if (file.size > mediaLimits.fileBytes) return { message: 'O arquivo excede 25 MiB.' }
  if (!file.size) return { message: 'O arquivo está vazio.' }

  try {
    return readHeader(new DataView(await file.slice(0, maximumHeaderBytes).arrayBuffer()), mime)
  } catch {
    return { message: 'Não foi possível ler o arquivo selecionado.' }
  }
}

export function splitBatches<T extends { file: Pick<File, 'size'> }>(entries: T[]) {
  const batches: T[][] = []
  let current: T[] = []
  let bytes = 0
  for (const entry of entries) {
    if (current.length >= mediaLimits.batchFiles || bytes + entry.file.size > mediaLimits.batchBytes) {
      batches.push(current)
      current = []
      bytes = 0
    }
    current.push(entry)
    bytes += entry.file.size
  }
  if (current.length) batches.push(current)
  return batches
}
