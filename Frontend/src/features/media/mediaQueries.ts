import { queryOptions } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { adminCacheKey } from '../../app/providers/queryClient'
import { projectKeys } from '../projects/projectQueries'
import type { Project } from '../projects/projectContract'
import { getGallery, getImage } from './media.api'

const mediaKey = [...adminCacheKey, 'media'] as const
const projectMediaKey = (id: string) => [...mediaKey, id] as const

export const mediaKeys = {
  gallery: (id: string) => [...projectMediaKey(id), 'gallery'] as const,
  details: (id: string) => [...projectMediaKey(id), 'detail'] as const,
  detail: (id: string, imageId: string) => [...projectMediaKey(id), 'detail', imageId] as const,
  writes: (id: string) => [...projectMediaKey(id), 'write'] as const,
}

export function galleryQuery(id: string) {
  return queryOptions({ queryKey: mediaKeys.gallery(id), queryFn: ({ signal }) => getGallery(id, signal) })
}

export function imageQuery(id: string, imageId: string) {
  return queryOptions({ queryKey: mediaKeys.detail(id, imageId), queryFn: ({ signal }) => getImage(id, imageId, signal) })
}

export async function refreshMedia(client: QueryClient, project: Project) {
  await Promise.all([
    client.invalidateQueries({ queryKey: mediaKeys.gallery(project.id), exact: true }),
    client.invalidateQueries({ queryKey: mediaKeys.details(project.id) }),
    client.invalidateQueries({ queryKey: projectKeys.detail(project.id), exact: true }),
    client.invalidateQueries({ queryKey: projectKeys.lists }),
    ...(project.status === 'PUBLISHED' ? [
      client.invalidateQueries({ queryKey: ['public', 'projects'] }),
      client.invalidateQueries({ queryKey: ['public', 'home'] }),
    ] : []),
  ])
}
