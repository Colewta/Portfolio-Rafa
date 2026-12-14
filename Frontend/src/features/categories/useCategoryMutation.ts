import { useRef } from 'react'
import { CancelledError, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminCacheRevision } from '../../app/providers/queryClient'
import { ApiHttpError } from '../../services/api/errors'
import { orderUnchanged } from '../../utils/adminOrder'
import type { OrderSnapshot } from '../../utils/adminOrder'
import type { Project } from '../projects/projectContract'
import { projectKeys } from '../projects/projectQueries'
import { createCategory, deleteCategory, reorderCategories, updateCategory } from './categories.api'
import type { AdminCategory, CategoryInput } from './categoryContract'
import { CategoryOrderConflict, CategoryOrderUnconfirmed } from './categoryErrors'
import { categoriesQuery, categoryKeys } from './categoryQueries'

type Write =
  | { kind: 'create'; input: CategoryInput }
  | { kind: 'update'; id: string; input: Partial<CategoryInput> }
  | { kind: 'delete'; id: string }
  | { kind: 'reorder'; snapshot: AdminCategory[]; proposed: string[]; items: OrderSnapshot[] }

export function useCategoryMutation() {
  const client = useQueryClient()
  const locked = useRef(false)
  const mutation = useMutation({
    mutationKey: categoryKeys.writes,
    gcTime: 0,
    retry: false,
    networkMode: 'always',
    mutationFn: async ({ write, revision }: { write: Write; revision: number }) => {
      function checkSession() {
        if (revision !== adminCacheRevision(client)) throw new CancelledError()
      }

      checkSession()
      try {
        if (write.kind === 'create') {
          const result = await createCategory(write.input)
          checkSession()
          return result
        }
        if (write.kind === 'update') {
          const result = await updateCategory(write.id, write.input)
          checkSession()
          return result
        }
        if (write.kind === 'delete') {
          await deleteCategory(write.id)
        } else {
          const query = { ...categoriesQuery, staleTime: 0 }
          const current = await client.fetchQuery(query)
          checkSession()
          if (!orderUnchanged(write.snapshot, current, ({ slug }) => slug)) throw new CategoryOrderConflict()
          await reorderCategories(write.items)
          checkSession()
          // A escrita respondeu 204. A leitura seguinte confirma a ordem efetiva do servidor.
          const saved = await client.fetchQuery(query).catch(() => { throw new CategoryOrderUnconfirmed() })
          if (saved.length !== write.proposed.length || saved.some(({ id }, index) => id !== write.proposed[index])) {
            throw new CategoryOrderUnconfirmed()
          }
        }
        checkSession()
      } catch (error) {
        checkSession()
        throw error
      }
    },
    onSuccess: async (category, { write, revision }) => {
      if (revision !== adminCacheRevision(client)) return
      if (write.kind !== 'reorder') {
        await client.cancelQueries({ queryKey: categoryKeys.list, exact: true })
        if (revision !== adminCacheRevision(client)) return
        if (category) {
          await client.cancelQueries({ queryKey: categoryKeys.detail(category.id), exact: true })
          if (revision !== adminCacheRevision(client)) return
          client.setQueryData(categoryKeys.detail(category.id), category)
          client.setQueryData<AdminCategory[]>(categoryKeys.list, (current) => current &&
            [...current.filter(({ id }) => id !== category.id), category].sort((left, right) =>
              left.sortOrder - right.sortOrder || (left.slug > right.slug ? 1 : left.slug < right.slug ? -1 : 0),
            ),
          )
        }
        if (write.kind === 'delete') {
          client.removeQueries({ queryKey: categoryKeys.detail(write.id), exact: true })
          client.setQueryData<AdminCategory[]>(categoryKeys.list, (current) =>
            current?.filter(({ id }) => id !== write.id),
          )
        }
      }

      const updates = [
        client.invalidateQueries({ queryKey: ['public', 'categories'] }),
        client.invalidateQueries({ queryKey: ['public', 'home'] }),
      ]
      if (write.kind === 'reorder') {
        updates.push(...write.items.map(({ id }) =>
          client.invalidateQueries({ queryKey: categoryKeys.detail(id), exact: true }),
        ))
      } else {
        updates.push(client.invalidateQueries({ queryKey: categoryKeys.list, exact: true }))
      }

      if (write.kind === 'update' && (write.input.name !== undefined || write.input.slug !== undefined)) {
        updates.push(
          client.invalidateQueries({ queryKey: projectKeys.lists }),
          client.invalidateQueries({
            queryKey: projectKeys.details,
            predicate: (query) => (query.state.data as Project | undefined)?.category.id === write.id,
          }),
          client.invalidateQueries({ queryKey: ['public', 'projects'] }),
        )
      }
      await Promise.all(updates)
    },
    onError: async (error, { write, revision }) => {
      if (revision !== adminCacheRevision(client)) return
      if (error instanceof CategoryOrderUnconfirmed) {
        // O PATCH retornou 204, mesmo que a confirmação por GET tenha falhado.
        if (write.kind === 'reorder') {
          await Promise.all([
            client.invalidateQueries({ queryKey: categoryKeys.list, exact: true }),
            client.invalidateQueries({ queryKey: categoryKeys.details }),
            client.invalidateQueries({ queryKey: ['public', 'categories'] }),
            client.invalidateQueries({ queryKey: ['public', 'home'] }),
          ])
        }
      } else if (error instanceof ApiHttpError && (error.status === 404 || error.code === 'CATEGORY_IN_USE' ||
        error.code === 'CONCURRENT_CONTENT_CHANGE')) {
        await client.invalidateQueries({ queryKey: categoryKeys.list, exact: true })
        if ('id' in write) await client.invalidateQueries({ queryKey: categoryKeys.detail(write.id), exact: true })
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
