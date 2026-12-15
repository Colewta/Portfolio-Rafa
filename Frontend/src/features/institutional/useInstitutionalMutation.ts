import { useRef } from 'react'
import { CancelledError, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminCacheRevision } from '../../app/providers/queryClient'
import { ApiHttpError } from '../../services/api/errors'
import { orderUnchanged } from '../../utils/adminOrder'
import type { OrderSnapshot } from '../../utils/adminOrder'
import type { Collection, CollectionItem, Singleton, WriteFields } from './contract'
import { deleteItem, reorderItems, updateSingleton, writeItem } from './institutional.api'
import { OrderChanged, OrderUnconfirmed } from './institutionalErrors'
import { collectionQuery, institutionalKeys, publicInstitutionalKeys } from './queries'

type Write =
  | { kind: 'singleton'; resource: Singleton; fields: WriteFields }
  | { kind: 'save'; resource: Collection; id?: string; fields: WriteFields }
  | { kind: 'delete'; resource: Collection; id: string }
  | { kind: 'order'; resource: Collection; snapshot: OrderSnapshot[]; proposed: string[]; items: OrderSnapshot[] }

function sortItems(items: CollectionItem[]) {
  return items.sort((left, right) => left.sortOrder - right.sortOrder ||
    (left.id === right.id ? 0 : left.id > right.id ? 1 : -1))
}

export function useInstitutionalMutation(resource: Singleton | Collection) {
  const client = useQueryClient()
  const locked = useRef(false)
  const mutation = useMutation({
    mutationKey: institutionalKeys.write(resource),
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    mutationFn: async ({ write, revision }: { write: Write; revision: number }) => {
      function checkSession() {
        if (revision !== adminCacheRevision(client)) throw new CancelledError()
      }

      checkSession()
      try {
        if (write.kind === 'singleton') {
          const saved = await updateSingleton(write.resource, write.fields)
          checkSession()
          return saved
        }
        if (write.kind === 'save') {
          const saved = await writeItem(write.resource, write.fields, write.id)
          checkSession()
          return saved
        }
        if (write.kind === 'delete') {
          await deleteItem(write.resource, write.id)
        } else {
          const query = { ...collectionQuery(write.resource), staleTime: 0 }
          const current = await client.fetchQuery(query)
          checkSession()
          if (!orderUnchanged(write.snapshot, current)) throw new OrderChanged()

          await reorderItems(write.resource, write.items)
          checkSession()
          const saved = await client.fetchQuery(query).catch(() => { throw new OrderUnconfirmed() })
          if (saved.length !== write.proposed.length || saved.some(({ id }, index) => id !== write.proposed[index])) {
            throw new OrderUnconfirmed()
          }
        }
        checkSession()
      } catch (error) {
        checkSession()
        throw error
      }
    },
    onSuccess: async (saved, { write, revision }) => {
      if (revision !== adminCacheRevision(client)) return
      const pub = write.resource === 'profile' ? publicInstitutionalKeys.profile : publicInstitutionalKeys.site
      if (write.kind === 'singleton') {
        const key = institutionalKeys.singleton(write.resource)
        await client.cancelQueries({ queryKey: key, exact: true })
        if (revision !== adminCacheRevision(client)) return
        if (saved) client.setQueryData(key, saved)
      } else if (write.kind !== 'order') {
        const listKey = institutionalKeys.list(write.resource)
        await client.cancelQueries({ queryKey: listKey, exact: true })
        if (revision !== adminCacheRevision(client)) return
        const item = saved && 'id' in saved ? saved : undefined
        if (item) {
          const detail = institutionalKeys.detail(write.resource, item.id)
          await client.cancelQueries({ queryKey: detail, exact: true })
          if (revision !== adminCacheRevision(client)) return
          client.setQueryData(detail, item)
          client.setQueryData<CollectionItem[]>(listKey, (rows) =>
            rows && sortItems([...rows.filter(({ id }) => id !== item.id), item]),
          )
        } else if (write.kind === 'delete') {
          client.removeQueries({ queryKey: institutionalKeys.detail(write.resource, write.id), exact: true })
          client.setQueryData<CollectionItem[]>(listKey, (rows) => rows?.filter(({ id }) => id !== write.id))
        }
        void client.invalidateQueries({ queryKey: listKey, exact: true })
      } else {
        await Promise.all(write.items.map(({ id }) =>
          client.invalidateQueries({ queryKey: institutionalKeys.detail(write.resource, id), exact: true }),
        ))
      }

      if (revision !== adminCacheRevision(client)) return
      await Promise.all([
        client.invalidateQueries({ queryKey: pub }),
        client.invalidateQueries({ queryKey: publicInstitutionalKeys.home }),
      ])
    },
    onError: async (error, { write, revision }) => {
      if (revision !== adminCacheRevision(client)) return
      if (write.kind === 'order' && error instanceof OrderUnconfirmed) {
        await Promise.all([
          client.invalidateQueries({ queryKey: institutionalKeys.list(write.resource), exact: true }),
          client.invalidateQueries({ queryKey: publicInstitutionalKeys.site }),
          client.invalidateQueries({ queryKey: publicInstitutionalKeys.home }),
          ...write.items.map(({ id }) =>
            client.invalidateQueries({ queryKey: institutionalKeys.detail(write.resource, id), exact: true }),
          ),
        ])
      } else if (write.kind !== 'singleton' && error instanceof ApiHttpError &&
        (error.status === 404 || error.code === 'CONCURRENT_CONTENT_CHANGE')) {
        await client.invalidateQueries({ queryKey: institutionalKeys.list(write.resource), exact: true })
        if (revision === adminCacheRevision(client) && 'id' in write && write.id) {
          await client.invalidateQueries({ queryKey: institutionalKeys.detail(write.resource, write.id), exact: true })
        }
      }
    },
  })

  async function run(write: Write) {
    if (locked.current) throw new CancelledError()
    locked.current = true
    const revision = adminCacheRevision(client)
    try {
      const saved = await mutation.mutateAsync({ write, revision })
      if (revision !== adminCacheRevision(client)) throw new CancelledError()
      return saved
    } finally {
      locked.current = false
      mutation.reset()
    }
  }

  return { run, pending: mutation.isPending }
}
