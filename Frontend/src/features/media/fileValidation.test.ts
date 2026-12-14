import { expect, it } from 'vitest'
import { splitBatches, validateLocalFile } from './fileValidation'
import { mediaLimits } from './mediaContract'
import { headerPng, pngFile } from './media.test-fixture'

it('lê dimensões no cabeçalho PNG e preserva arquivos sem MIME informado', async () => {
  await expect(validateLocalFile(new File([headerPng()], 'planta.png')))
    .resolves.toEqual({ mime: 'image/png', dimensions: { width: 64, height: 48 } })
})

it('rejeita extensões, MIME ou assinatura incompatíveis', async () => {
  for (const file of [
    pngFile('planta.svg'),
    new File([headerPng()], 'planta.png', { type: 'image/jpeg' }),
    new File([headerPng()], 'planta.webp', { type: 'image/webp' }),
  ]) {
    await expect(validateLocalFile(file)).resolves.toHaveProperty('message')
  }
})

it('rejeita arquivos acima do limite sem ler seu conteúdo e limita pixels', async () => {
  const huge = new File([], 'grande.png', { type: 'image/png' })
  Object.defineProperty(huge, 'size', { value: mediaLimits.fileBytes + 1 })
  await expect(validateLocalFile(huge)).resolves.toEqual({ message: 'O arquivo excede 25 MiB.' })
  const pixels = new File([headerPng(10_000, 10_000)], 'grande-dimensao.png')
  await expect(validateLocalFile(pixels)).resolves.toMatchObject({ message: expect.stringContaining('50 megapixels') })
})

it('identifica o sinal de animação no cabeçalho WebP', async () => {
  const bytes = new Uint8Array(30)
  for (const [index, character] of [...'RIFFxxxxWEBPVP8X'].entries()) bytes[index] = character.charCodeAt(0)
  bytes[20] = 2
  await expect(validateLocalFile(new File([bytes], 'animado.webp')))
    .resolves.toMatchObject({ message: expect.stringContaining('estática') })
})

it('divide em lotes estáveis pelo número de arquivos e total de bytes', () => {
  const entries = Array.from({ length: 12 }, (_, id) => ({ id, file: { size: mediaLimits.fileBytes } }))
  expect(splitBatches(entries).map((batch) => batch.map(({ id }) => id)))
    .toEqual([[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]])
  expect(splitBatches([{ file: { size: mediaLimits.batchBytes } }, { file: { size: 1 } }]).map((batch) => batch.length))
    .toEqual([1, 1])
})
