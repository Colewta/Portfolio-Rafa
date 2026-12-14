import { useEffect, useRef, useState } from 'react'
import { CancelledError, isCancelledError, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminCacheRevision, trackAdminRequest } from '../../app/providers/queryClient'
import { isUnauthorized } from '../../services/api/errors'
import type { Project } from '../projects/projectContract'
import { splitBatches, validateLocalFile } from './fileValidation'
import { uploadImages } from './media.api'
import type { UploadEntry } from './media.api'
import { metadataSchema } from './mediaContract'
import type { ImageType, MetadataFields } from './mediaContract'
import { mediaErrorMessage, uncertainUpload } from './mediaErrors'
import { galleryQuery, mediaKeys, refreshMedia } from './mediaQueries'

type LocalFile = { file: File; mime: string; preview: boolean; fields: MetadataFields }
type QueueRow = { id: string; name: string; bytes: number } & (
  | { state: 'queued' | 'failed' | 'uncertain'; source: LocalFile; message?: string }
  | { state: 'rejected' | 'done'; source?: never; message?: string }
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
  controller: AbortController
  batches: BatchEntry[][]
  revision: number
}

export function useUploadQueue(project: Project) {
  const client = useQueryClient()
  const [rows, setRows] = useState<QueueRow[]>([])
  const [reading, setReading] = useState(false)
  const [transfer, setTransfer] = useState<Transfer>()
  const [validation, setValidation] = useState(false)
  const [feedback, setFeedback] = useState<string>()
  const [error, setError] = useState<string>()
  const [reviewed, setReviewed] = useState(false)
  const [checking, setChecking] = useState(false)
  const selecting = useRef(false)
  const active = useRef<UploadRun>(null)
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

  const mutation = useMutation({
    mutationKey: mediaKeys.writes(project.id),
    networkMode: 'always',
    gcTime: 0,
    mutationFn: async () => {
      const run = active.current
      if (!run || !inSession(run.revision)) throw new CancelledError()
      const { batches, controller, revision } = run
      const total = batches.flat().reduce((sum, entry) => sum + entry.file.size, 0)
      let transferred = 0
      let confirmed = 0

      for (const [index, batch] of batches.entries()) {
        if (!inSession(revision)) throw new CancelledError()
        const ids = batch.map(({ id }) => id)
        const bytes = batch.reduce((sum, entry) => sum + entry.file.size, 0)
        const status = { batch: index + 1, batches: batches.length, ids }
        const percent = (fraction: number) => Math.min(100, Math.floor(fraction * 100))
        if (controller.signal.aborted) break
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
          setRows((previous) => previous.map((item): QueueRow => ids.includes(item.id)
            ? { id: item.id, name: item.name, bytes: item.bytes, state: 'done' }
            : item))
        } catch (failure) {
          if (!inSession(revision)) throw new CancelledError()
          if (isUnauthorized(failure)) throw failure
          setTransfer(undefined)
          const uncertain = uncertainUpload(failure)
          const message = controller.signal.aborted ? 'Envio interrompido.' : mediaErrorMessage(failure)
          setRows((previous) => previous.map((item) => ids.includes(item.id) && item.source
            ? { ...item, state: uncertain ? 'uncertain' : 'failed', message }
            : item))
          setError(uncertain ? message + ' Confira a galeria antes de liberar o reenvio.' : message)
          if (uncertain) {
            try {
              await refreshMedia(client, project)
              if (inSession(revision) && client.getQueryState(mediaKeys.gallery(project.id))?.status === 'success') {
                setReviewed(true)
              }
            } catch (checkError) {
              if (isUnauthorized(checkError)) throw checkError
            }
          } else if (confirmed) {
            await refreshMedia(client, project)
          }
          return confirmed
        }
      }
      if (confirmed && inSession(revision)) await refreshMedia(client, project)
      return confirmed
    },
  })

  async function add(files: File[]) {
    if (!files.length || selecting.current || active.current) return
    selecting.current = true
    setReading(true)
    setFeedback(undefined)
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
      setRows((previous) => [...previous.filter((item) => item.state !== 'done'), ...selected])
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
    setRows((previous) => previous.filter((item) => item.id !== id))
  }

  function clear() {
    setRows([])
    setError(undefined)
    setFeedback(undefined)
    setValidation(false)
    setReviewed(false)
  }

  async function verify() {
    const revision = adminCacheRevision(client)
    setChecking(true)
    setReviewed(false)
    try {
      await client.fetchQuery({ ...galleryQuery(project.id), staleTime: 0 })
      if (inSession(revision)) setReviewed(true)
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

  async function send() {
    if (active.current || selecting.current || rows.some(({ state }) => state === 'uncertain')) return
    const entries: BatchEntry[] = []
    for (const row of rows) {
      if (!row.source) continue
      const metadata = metadataSchema.safeParse(row.source.fields)
      if (!metadata.success) {
        setValidation(true)
        return
      }
      entries.push({ id: row.id, file: row.source.file, mime: row.source.mime,
        metadata: { ...metadata.data, caption: metadata.data.caption || null } })
    }
    if (!entries.length) return

    const controller = new AbortController()
    const revision = adminCacheRevision(client)
    active.current = { controller, revision, batches: splitBatches(entries) }
    const untrack = trackAdminRequest(client, controller)
    setError(undefined)
    setFeedback(undefined)
    setReviewed(false)
    setValidation(false)
    try {
      const confirmed = await mutation.mutateAsync()
      if (inSession(revision) && confirmed > 0) {
        setFeedback(confirmed === 1 ? '1 imagem confirmada.' : confirmed + ' imagens confirmadas.')
      }
    } catch (failure) {
      if (inSession(revision) && !isCancelledError(failure)) setError(mediaErrorMessage(failure))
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
    rows, reading, feedback, error, transfer, validation, checking, reviewed,
    pending: mutation.isPending,
    add, edit, setType, remove, clear, send, verify, release, cancel: () => active.current?.controller.abort(),
  }
}
