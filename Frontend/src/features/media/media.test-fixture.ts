import { vi } from 'vitest'
import { mockProjects, problem, sample } from '../projects/projects.test-fixture'
import type { GalleryImage } from './mediaContract'

export const galleryPath = '/admin/projects/' + sample.id + '/images'
export const coverPath = '/admin/projects/' + sample.id + '/cover'
export const screenPath = '/admin/projects/' + sample.id + '/images'

export function managedImage(id: string, caption: string, sortOrder = 0): GalleryImage {
  const path = '/api/v1/admin/media/' + id
  return {
    id, caption, alt: 'Descrição de ' + caption, url: path + '/large', isCover: false,
    width: 960, height: 640, sortOrder, type: 'RENDER', createdAt: sample.createdAt, updatedAt: sample.updatedAt,
    variants: [
      { kind: 'thumbnail', url: path + '/thumbnail', format: 'webp', width: 480, height: 320, sizeBytes: 1024 },
      { kind: 'medium', url: path + '/medium', format: 'webp', width: 960, height: 640, sizeBytes: 2048 },
      { kind: 'large', url: path + '/large', format: 'webp', width: 960, height: 640, sizeBytes: 2048 },
    ],
    original: { url: path + '/original', format: 'png', sizeBytes: 4096 },
    processingProfile: 'VISUAL',
  }
}

export const patio = { ...managedImage('patio-img', 'Render do pátio'), caption: 'Render do pátio', isCover: true }
export const floorPlan = { ...managedImage('planta-img', 'Planta do térreo', 1), caption: 'Planta do térreo', type: 'PLAN' } as const
export const legacy: GalleryImage = {
  ...managedImage('arquivo-legado', 'Acervo anterior', 2),
  url: '/acervo/imagem.jpg',
  variants: undefined,
  original: undefined,
  processingProfile: undefined,
  width: null,
  height: null,
}

export function galleryFixture(initial: GalleryImage[] = [patio, floorPlan]) {
  const api = mockProjects([sample])
  const images = initial.map((image) => ({ ...image }))
  let expired = false
  let intercept: ((url: URL, method: string) => Response | undefined) | undefined
  api.onRequest((url, options) => {
    const method = options.method ?? 'GET'
    const path = url.pathname.replace('/api/v1', '')
    if (expired && path.startsWith('/admin/')) return problem(401, 'AUTHENTICATION_REQUIRED')
    const overridden = intercept?.(url, method)
    if (overridden) return overridden
    const data = options.body ? JSON.parse(String(options.body)) : undefined
    if (path === galleryPath) return Response.json({ data: [...images].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)) })
    if (path === coverPath) {
      images.forEach((image) => { image.isCover = method === 'PUT' && image.id === data.imageId })
      if (method === 'DELETE') return new Response(null, { status: 204 })
      return Response.json({ data: images.find(({ isCover }) => isCover) })
    }
    if (path === galleryPath + '/reorder') {
      for (const item of data.items) {
        const image = images.find(({ id }) => id === item.id)
        if (image) image.sortOrder = item.sortOrder
      }
      return new Response(null, { status: 204 })
    }
    if (!path.startsWith(galleryPath + '/')) return undefined
    const index = images.findIndex(({ id }) => path === galleryPath + '/' + id)
    if (index === -1) return problem(404, 'IMAGE_NOT_FOUND')
    if (method === 'DELETE') {
      images.splice(index, 1)
      return new Response(null, { status: 204 })
    }
    if (method === 'PATCH') Object.assign(images[index], data)
    return Response.json({ data: images[index] })
  })
  return { ...api, images, expire: () => { expired = true; api.expire() }, intercept: (callback: typeof intercept) => { intercept = callback } }
}

export function headerPng(width = 64, height = 48) {
  const bytes = new Uint8Array(28)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

export function pngFile(name: string) {
  return new File([headerPng()], name, { type: 'image/png' })
}

export class MockUpload extends EventTarget {
  static requests: MockUpload[] = []
  upload = new EventTarget()
  headers = new Headers()
  responseText = ''
  status = 0
  withCredentials = false
  url = ''
  body?: FormData
  requestHeaders = new Headers()

  open(_method: string, url: string) { this.url = url }
  setRequestHeader(name: string, value: string) { this.requestHeaders.set(name, value) }
  getResponseHeader(name: string) { return this.headers.get(name) }
  send(body: FormData) {
    this.body = body
    MockUpload.requests.push(this)
  }
  abort() { this.dispatchEvent(new Event('abort')) }
  progress(loaded: number, total: number) {
    this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded, total }))
  }
  processing() { this.upload.dispatchEvent(new Event('load')) }
  respond(status: number, body: object) {
    this.status = status
    this.responseText = JSON.stringify(body)
    this.headers.set('Content-Type', 'application/json')
    this.dispatchEvent(new Event('load'))
  }
}

export function stubUploads() {
  MockUpload.requests = []
  vi.stubGlobal('XMLHttpRequest', MockUpload)
  const make = vi.fn(() => 'blob:preview-' + crypto.randomUUID())
  const revoke = vi.fn()
  const NativeUrl = URL
  vi.stubGlobal('URL', class extends NativeUrl {
    static createObjectURL = make
    static revokeObjectURL = revoke
  })
  return { requests: MockUpload.requests, make, revoke }
}
