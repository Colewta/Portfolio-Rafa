import type { z } from 'zod'
import { apiFetch, apiRequestUrl } from '../../services/api/client'
import { ApiNetworkError, ApiProtocolError } from '../../services/api/errors'
import { decodeApiResponse } from '../../services/api/response'
import type { ReorderItem } from '../projects/projectContract'
import { galleryResponse, imageResponse } from './mediaContract'
import type { ImageMetadata, ImagePatch } from './mediaContract'

function projectPath(id: string) {
  return `/admin/projects/${encodeURIComponent(id)}` as const
}

function galleryPath(id: string) {
  return `${projectPath(id)}/images` as const
}

function imagePath(projectId: string, imageId: string) {
  return `${galleryPath(projectId)}/${encodeURIComponent(imageId)}` as const
}

function decode<T>(schema: z.ZodType<T>, payload: unknown) {
  const result = schema.safeParse(payload)
  if (!result.success) throw new ApiProtocolError()
  return result.data
}

export async function getGallery(projectId: string, signal: AbortSignal) {
  return decode(galleryResponse, await apiFetch(galleryPath(projectId), { signal, cache: 'no-store' })).data
}

export async function getImage(projectId: string, imageId: string, signal: AbortSignal) {
  return decode(imageResponse, await apiFetch(imagePath(projectId, imageId), { signal, cache: 'no-store' })).data
}

export async function updateImage(projectId: string, imageId: string, json: ImagePatch) {
  return decode(imageResponse, await apiFetch(imagePath(projectId, imageId), { method: 'PATCH', json })).data
}

export async function deleteImage(projectId: string, imageId: string) {
  await apiFetch(imagePath(projectId, imageId), { method: 'DELETE' })
}

export async function writeOrder(projectId: string, items: ReorderItem[]) {
  await apiFetch(`${galleryPath(projectId)}/reorder`, { method: 'PATCH', json: { items } })
}

export async function selectCover(projectId: string, imageId: string) {
  return decode(imageResponse, await apiFetch(`${projectPath(projectId)}/cover`, {
    method: 'PUT', json: { imageId },
  })).data
}

export async function clearCover(projectId: string) {
  await apiFetch(`${projectPath(projectId)}/cover`, { method: 'DELETE' })
}

export type UploadEntry = { file: File; mime: string; metadata: ImageMetadata; clientId?: string }
type UploadCallbacks = {
  signal: AbortSignal
  onProgress: (fraction: number | undefined) => void
  onProcessing: () => void
}

export function uploadImages(projectId: string, entries: UploadEntry[], callbacks: UploadCallbacks) {
  const { signal, onProgress, onProcessing } = callbacks
  const url = apiRequestUrl(galleryPath(projectId))
  const body = new FormData()
  for (const { file, mime } of entries) {
    const content = file.type === mime ? file : file.slice(0, file.size, mime)
    body.append('files', content, file.name)
  }
  body.set('metadata', JSON.stringify(entries.map(({ metadata, clientId }) => ({ ...metadata, clientId }))))

  return new Promise<ReturnType<typeof galleryResponse.parse>['data']>((resolve, reject) => {
    signal.throwIfAborted()
    const request = new XMLHttpRequest()
    function abort() { request.abort() }
    function finish() { signal.removeEventListener('abort', abort) }

    request.upload.addEventListener('progress', (event) => {
      onProgress(event.lengthComputable && event.total > 0 ? event.loaded / event.total : undefined)
    })
    request.upload.addEventListener('load', onProcessing)
    request.addEventListener('abort', () => {
      finish()
      reject(signal.reason ?? new DOMException('Envio interrompido.', 'AbortError'))
    })
    function connectionLost(event: ProgressEvent) {
      finish()
      reject(new ApiNetworkError(event.type))
    }
    request.addEventListener('error', connectionLost)
    request.addEventListener('timeout', connectionLost)
    request.addEventListener('load', () => {
      finish()
      try {
        if (!request.status) throw new ApiNetworkError('O navegador não recebeu uma resposta HTTP.')
        const payload = decodeApiResponse(
          request.status, request.responseText,
          request.getResponseHeader('Content-Type'), request.getResponseHeader('X-Request-Id'),
        )
        const result = decode(galleryResponse, payload).data
        if (result.length !== entries.length || new Set(result.map(({ id }) => id)).size !== entries.length ||
          entries.some(({ clientId }, index) => clientId && clientId !== result[index].id)) {
          throw new ApiProtocolError('A resposta do lote está incompleta.')
        }
        resolve(result)
      } catch (error) {
        reject(error)
      }
    })

    try {
      request.open('POST', url)
      request.withCredentials = true
      request.timeout = 15 * 60_000
      request.setRequestHeader('Accept', 'application/json')
      signal.addEventListener('abort', abort, { once: true })
      request.send(body)
    } catch (error) {
      finish()
      reject(error)
    }
  })
}
