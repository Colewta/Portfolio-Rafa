import { useRef } from 'react'
import { CancelledError, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminCacheRevision } from '../../app/providers/queryClient'
import type { ProjectInput, ProjectSummary, ProjectTransition, ReorderItem } from './projectContract'
import { projectKeys } from './projectQueries'
import { categoryKeys } from '../categories/categoryQueries'
import { createProject, deleteProject, reorderProjects, transitionProject, updateProject } from './projects.api'
import { ApiHttpError } from '../../services/api/errors'

type Write =
  | { kind: 'create'; input: ProjectInput & { clientId?: string } }
  | { kind: 'update'; project: ProjectSummary; input: Partial<ProjectInput> }
  | { kind: 'status'; project: ProjectSummary; action: ProjectTransition }
  | { kind: 'delete'; project: ProjectSummary }
  | { kind: 'reorder'; items: ReorderItem[] }

async function writeProject(write: Write) {
  switch (write.kind) {
    case 'create': return createProject(write.input)
    case 'update': return updateProject(write.project.id, write.input)
    case 'status': return transitionProject(write.project.id, write.action)
    case 'delete': return deleteProject(write.project.id)
    case 'reorder': return reorderProjects(write.items)
  }
}

export function useProjectMutation() {
  const client = useQueryClient()
  const locked = useRef(false)
  const mutation = useMutation({
    mutationKey: projectKeys.writes,
    networkMode: 'always',
    gcTime: 0,
    mutationFn: async ({ write, revision }: { write: Write; revision: number }) => {
      function checkSession() {
        if (revision !== adminCacheRevision(client)) throw new CancelledError()
      }

      checkSession()
      try {
        const result = await writeProject(write)
        checkSession()
        return result
      } catch (error) {
        checkSession()
        throw error
      }
    },
    onSuccess: async (result, { write, revision }) => {
      if (revision !== adminCacheRevision(client)) return
      if (result) {
        await client.cancelQueries({ queryKey: projectKeys.detail(result.id), exact: true })
        if (revision !== adminCacheRevision(client)) return
        client.setQueryData(projectKeys.detail(result.id), result)
      } else if (write.kind === 'delete') {
        client.removeQueries({ queryKey: projectKeys.detail(write.project.id), exact: true })
      }

      const refresh = [client.invalidateQueries({ queryKey: projectKeys.lists })]
      if (write.kind === 'create' || write.kind === 'delete' || write.kind === 'status' ||
        (write.kind === 'update' && write.input.categoryId !== undefined)) {
        refresh.push(client.invalidateQueries({ queryKey: categoryKeys.list }))
      }

      if (write.kind === 'reorder') {
        refresh.push(...write.items.map(({ id }) =>
          client.invalidateQueries({ queryKey: projectKeys.detail(id), exact: true }),
        ))
      }

      const wasPublished = 'project' in write && write.project.status === 'PUBLISHED'
      if (wasPublished || result?.status === 'PUBLISHED' || write.kind === 'reorder') {
        refresh.push(
          client.invalidateQueries({ queryKey: ['public', 'projects'] }),
          client.invalidateQueries({ queryKey: ['public', 'home'] }),
        )
        if (write.kind === 'status' || (write.kind === 'update' && write.input.categoryId !== undefined)) {
          refresh.push(client.invalidateQueries({ queryKey: ['public', 'categories'] }))
        }
      }
      await Promise.all(refresh)
    },
    onError: async (error, { write, revision }) => {
      if (revision !== adminCacheRevision(client) || !(error instanceof ApiHttpError)) return
      if (error.code === 'CATEGORY_NOT_FOUND') {
        await client.invalidateQueries({ queryKey: categoryKeys.list })
      } else if (error.status === 409 || error.code === 'PROJECT_NOT_FOUND') {
        await Promise.all([
          client.invalidateQueries({ queryKey: projectKeys.lists }),
          'project' in write
            ? client.invalidateQueries({ queryKey: projectKeys.detail(write.project.id), exact: true })
            : Promise.resolve(),
        ])
      }
    },
  })

  async function run(write: Write) {
    if (locked.current) throw new CancelledError()
    locked.current = true
    const revision = adminCacheRevision(client)
    try {
      const result = await mutation.mutateAsync({ write, revision })
      if (revision !== adminCacheRevision(client)) throw new CancelledError()
      return result
    } finally {
      locked.current = false
      mutation.reset()
    }
  }

  return { run, pending: mutation.isPending }
}
