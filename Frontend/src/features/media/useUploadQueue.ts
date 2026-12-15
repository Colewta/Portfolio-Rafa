import { useEffect, useRef, useState } from 'react'
import { CancelledError, isCancelledError, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminCacheRevision, trackAdminRequest } from '../../app/providers/queryClient'
import { useAdminFeedback } from '../../Components/admin/adminFeedback'
import { isUnauthorized } from '../../services/api/errors'
import type { Project } from '../projects/projectContract'
import { splitBatches, validateLocalFile } from './fileValidation'
import { uploadImages } from './media.api'
import type { UploadEntry } from './media.api'
import { metadataSchema } from './mediaContract'
import type { GalleryImage, ImageType, MetadataFields } from './mediaContract'
import { mediaErrorMessage, uncertainUpload } from './mediaErrors'
import { galleryQuery, mediaKeys, refreshMedia } from './mediaQueries'

type LocalFile = { file: File; mime: string; preview: boolean; fields: MetadataFields }
type QueueRow = { id: string; name: string; bytes: number; message?: string } & (
  | { state: 'queued' | 'failed' | 'uncertain'; source: LocalFile; protected?: boolean; image?: never }
  | { state: 'rejected'; source?: never; protected?: never; image?: never }
  | { state: 'done'; source?: never; protected?: never; image: GalleryImage }
)
type BatchEntry = UploadEntry & { id: string }
type Transfer = {
  phase: 'uploading' | 'processing'
  batch: number
  batches: number
  ids: string[]
  batchPercent?: number
  overallPercent?: number
}
type UploadRun = {
  project: Project
  controller: AbortController
  batches: BatchEntry[][]
  revision: number
}

export function useUploadQueue(project: Project | undefined, integrated = false) {
  const client = useQueryClient()
  const notify = useAdminFeedback()
  const [rows, setRows] = useState<QueueRow[]>([])
  const [reading, setReading] = useState(false)
  const [transfer, setTransfer] = useState<Transfer>()
  const [validation, setValidation] = useState(false)
  const [error, setError] = useState<string>()
  const [reviewed, setReviewed] = useState(false)
  const [checking, setChecking] = useState(false)
  const selecting = useRef(false)
  const active = useRef<UploadRun>(null)
  const target = useRef<Project | undefined>(project)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      active.current?.controller.abort()
    }
  }, [])

  function inSession(revision: number) {
    return mounted.current && revision === adminCacheRevision(client)
  }

  function confirmRows(images: GalleryImage[], ids: string[]) {
    const mapping = new Map(ids.map((id, index) => [id, images[index]]))
    setRows((previous) => previous.map((item): QueueRow => {
      const image = mapping.get(item.id)
      return image ? { id: item.id, name: item.name, bytes: item.bytes, state: 'done', image } : item
    }))
  }

  async function reviewGallery(project: Project, revision: number, uncertainIds: string[] = []) {
    const images = await client.fetchQuery({ ...galleryQuery(project.id), staleTime: 0 })
    if (!inSession(revision)) return
    if (integrated) {
      const ids = images.map(({ id }) => id)
      confirmRows(images, ids)
      if (uncertainIds.every((id) => ids.includes(id))) setError(undefined)
    }
    setReviewed(true)
  }

  const mutation = useMutation({
    mutationKey: mediaKeys.writes(project?.id ?? 'new'),
    networkMode: 'always',
    gcTime: 0,
    mutationFn: async () => {
      const run = active.current
      if (!run || !inSession(run.revision)) throw new CancelledError()
      const { batches, controller, revision, project } = run
      const total = batches.flat().reduce((sum, entry) => sum + entry.file.size, 0)
      let transferred = 0
      let confirmed = 0

      for (const [index, batch] of batches.entries()) {
        if (!inSession(revision)) throw new CancelledError()
        if (controller.signal.aborted) return { confirmed, complete: false }
        const ids = batch.map(({ id }) => id)
        const bytes = batch.reduce((sum, entry) => sum + entry.file.size, 0)
        const status = { batch: index + 1, batches: batches.length, ids }
        const percent = (fraction: number) => Math.min(100, Math.floor(fraction * 100))
        setTransfer({ ...status, phase: 'uploading' })

        try {
          const images = await uploadImages(project.id, batch, {
            signal: controller.signal,
            onProgress: (fraction) => {
              if (!inSession(revision)) return
              const batchPercent = fraction === undefined ? undefined : percent(fraction)
              const overallPercent = fraction === undefined ? undefined : percent((transferred + fraction * bytes) / total)
              setTransfer({ ...status, phase: 'uploading', batchPercent, overallPercent })
            },
            onProcessing: () => {
              if (inSession(revision)) {
                setTransfer({ ...status, phase: 'processing', batchPercent: 100, overallPercent: percent((transferred + bytes) / total) })
              }
            },
          })
          if (!inSession(revision)) throw new CancelledError()
          confirmed += images.length
          transferred += bytes
          const placed = new Set(images.map(({ id }) => id))
          client.setQueryData(mediaKeys.gallery(project.id), (previous: typeof images | undefined) =>
            previous && [...previous.filter(({ id }) => !placed.has(id)), ...images],
          )
          confirmRows(images, ids)
        } catch (failure) {
          if (!inSession(revision)) throw new CancelledError()
          if (isUnauthorized(failure)) throw failure
          setTransfer(undefined)
          const uncertain = uncertainUpload(failure)
          const message = controller.signal.aborted ? 'Envio interrompido.' : mediaErrorMessage(failure)
          setRows((previous) => previous.map((item) => ids.includes(item.id) && item.source
            ? { ...item, state: uncertain ? 'uncertain' : 'failed', message,
              protected: integrated && (uncertain || item.protected) }
            : item))
          setError(uncertain ? message + ' Confira a galeria antes de liberar o reenvio.' : message)
          if (uncertain) {
            try {
              await refreshMedia(client, project)
              if (integrated) await reviewGallery(project, revision, ids)
              else if (inSession(revision) && client.getQueryState(mediaKeys.gallery(project.id))?.status === 'success') {
                setReviewed(true)
              }
            } catch (checkError) {
              if (isUnauthorized(checkError)) throw checkError
            }
          } else if (confirmed) {
            await refreshMedia(client, project)
          }
          return { confirmed, complete: false }
        }
      }
      if (confirmed && inSession(revision)) await refreshMedia(client, project)
      return { confirmed, complete: !controller.signal.aborted }
    },
  })

  async function add(files: File[]) {
    if (!files.length || selecting.current || active.current) return
    selecting.current = true
    setReading(true)
    const revision = adminCacheRevision(client)
    const selected: QueueRow[] = []
    try {
      for (const file of files) {
        const result = await validateLocalFile(file)
        if (!inSession(revision)) return
        const row = { id: crypto.randomUUID(), name: file.name, bytes: file.size }
        selected.push('message' in result
          ? { ...row, state: 'rejected', message: result.message }
          : { ...row, state: 'queued', source: {
            file, mime: result.mime, preview: Boolean(result.dimensions),
            fields: { type: 'RENDER', alt: '', caption: '' },
          } })
      }
      setRows((previous) => [...previous.filter((item) => integrated || item.state !== 'done'), ...selected])
    } finally {
      selecting.current = false
      if (inSession(revision)) setReading(false)
    }
  }

  function edit(id: string, fields: Partial<MetadataFields>) {
    setRows((previous) => previous.map((item) => item.id === id && item.source && item.state !== 'uncertain'
      ? { ...item, source: { ...item.source, fields: { ...item.source.fields, ...fields } } }
      : item))
  }

  function setType(type: ImageType) {
    setRows((previous) => previous.map((item) => item.source && item.state !== 'uncertain'
      ? { ...item, source: { ...item.source, fields: { ...item.source.fields, type } } }
      : item))
  }

  function remove(id: string) {
    setRows((previous) => previous.filter((item) =>
      item.id !== id || integrated && (item.protected || item.state === 'done')))
  }

  function move(id: string, destination: number) {
    setRows((previous) => {
      const index = previous.findIndex((item) => item.id === id)
      if (index < 0 || destination < 0 || destination >= previous.length || index === destination) return previous
      const updated = [...previous]
      const [row] = updated.splice(index, 1)
      updated.splice(destination, 0, row)
      return updated
    })
  }

  function clear() {
    setRows((previous) => integrated ? previous.filter((item) => item.protected || item.state === 'done') : [])
    setError(undefined)
    setValidation(false)
    setReviewed(false)
  }

  async function verify() {
    const current = target.current
    if (!current) return
    const revision = adminCacheRevision(client)
    setChecking(true)
    setReviewed(false)
    try {
      await reviewGallery(current, revision, rows.filter(({ state }) => state === 'uncertain').map(({ id }) => id))
    } catch (failure) {
      if (inSession(revision)) setError(mediaErrorMessage(failure, 'Não foi possível conferir a galeria.'))
    } finally {
      if (inSession(revision)) setChecking(false)
    }
  }

  function release() {
    if (!reviewed || active.current) return
    setRows((previous) => previous.map((item) => item.state === 'uncertain'
      ? { ...item, state: 'queued', message: undefined }
      : item))
    setError(undefined)
    setReviewed(false)
  }

  function prepare() {
    if (active.current || selecting.current || rows.some(({ state }) => state === 'uncertain')) return undefined
    if (integrated && rows.some(({ state }) => state === 'rejected')) {
      setError('Remova os arquivos rejeitados ou selecione versões válidas antes de continuar.')
      return undefined
    }
    const entries: BatchEntry[] = []
    for (const row of rows) {
      if (!row.source) continue
      const metadata = metadataSchema.safeParse(row.source.fields)
      if (!metadata.success) {
        setValidation(true)
        return undefined
      }
      entries.push({ id: row.id, clientId: integrated ? row.id : undefined, file: row.source.file, mime: row.source.mime,
        metadata: { ...metadata.data, caption: metadata.data.caption || null } })
    }
    setValidation(false)
    return entries
  }

  async function send(current = project) {
    if (!current) return false
    const entries = prepare()
    if (!entries) return false
    if (!entries.length) {
      setError(undefined)
      return true
    }

    const controller = new AbortController()
    const revision = adminCacheRevision(client)
    target.current = current
    active.current = { project: current, controller, revision, batches: splitBatches(entries) }
    const untrack = trackAdminRequest(client, controller)
    setError(undefined)
    setReviewed(false)
    try {
      const result = await mutation.mutateAsync()
      if (!inSession(revision)) throw new CancelledError()
      if (!integrated && result.confirmed > 0) {
        notify(result.confirmed === 1 ? '1 imagem confirmada.' : result.confirmed + ' imagens confirmadas.')
      }
      return result.complete
    } catch (failure) {
      if (integrated && (isUnauthorized(failure) || isCancelledError(failure))) throw failure
      if (inSession(revision) && !isCancelledError(failure)) setError(mediaErrorMessage(failure))
      return false
    } finally {
      active.current = null
      untrack()
      if (inSession(revision)) {
        setTransfer(undefined)
        mutation.reset()
      }
    }
  }

  return {
    rows, reading, error, transfer, validation, checking, reviewed, pending: mutation.isPending,
    add, edit, setType, remove, move, clear, send, prepare, verify, release, cancel: () => active.current?.controller.abort(),
  }
}
