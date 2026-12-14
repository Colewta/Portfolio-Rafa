import { useRef } from 'react'
import { CancelledError, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminCacheRevision } from '../../app/providers/queryClient'
import { ApiHttpError } from '../../services/api/errors'
import type { Project, ReorderItem } from '../projects/projectContract'
import { orderUnchanged } from '../../utils/adminOrder'
import type { OrderSnapshot } from '../../utils/adminOrder'
import { clearCover, deleteImage, selectCover, updateImage, writeOrder } from './media.api'
import type { ImagePatch } from './mediaContract'
import { galleryQuery, mediaKeys, refreshMedia } from './mediaQueries'

export class GalleryOrderConflict extends Error {}

type Write =
  | { kind: 'edit'; imageId: string; input: ImagePatch }
  | { kind: 'cover'; imageId: string }
  | { kind: 'clear' }
  | { kind: 'delete'; imageId: string }
  | { kind: 'reorder'; snapshot: OrderSnapshot[]; items: ReorderItem[] }

export function useMediaMutation(project: Project) {
  const client = useQueryClient()
  const locked = useRef(false)
  const id = project.id
  const mutation = useMutation({
    mutationKey: mediaKeys.writes(id),
    gcTime: 0,
    networkMode: 'always',
    mutationFn: async ({ write, revision }: { write: Write; revision: number }) => {
      function checkSession() {
        if (revision !== adminCacheRevision(client)) throw new CancelledError()
      }
      checkSession()
      try {
        switch (write.kind) {
          case 'edit': await updateImage(id, write.imageId, write.input); break
          case 'cover': await selectCover(id, write.imageId); break
          case 'clear': await clearCover(id); break
          case 'delete': await deleteImage(id, write.imageId); break
          case 'reorder': {
            const current = await client.fetchQuery({ ...galleryQuery(id), staleTime: 0 })
            checkSession()
            if (!orderUnchanged(write.snapshot, current)) throw new GalleryOrderConflict()
            await writeOrder(id, write.items)
            break
          }
        }
        checkSession()
      } catch (error) {
        checkSession()
        throw error
      }
    },
    onSuccess: async (_result, { write, revision }) => {
      if (revision !== adminCacheRevision(client)) return
      if (write.kind === 'delete') client.removeQueries({ queryKey: mediaKeys.detail(id, write.imageId), exact: true })
      await refreshMedia(client, project)
    },
    onError: async (error, { revision }) => {
      if (revision !== adminCacheRevision(client)) return
      if (error instanceof ApiHttpError && (error.status === 409 || error.status === 404)) {
        await refreshMedia(client, project)
      }
    },
  })

  async function run(write: Write) {
    if (locked.current) throw new CancelledError()
    const revision = adminCacheRevision(client)
    locked.current = true
    try {
      await mutation.mutateAsync({ write, revision })
      if (revision !== adminCacheRevision(client)) throw new CancelledError()
    } finally {
      locked.current = false
      mutation.reset()
    }
  }

  return { run, busy: mutation.isPending }
}
