import { useEffect, useRef, useState } from 'react'
import { CancelledError, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminCacheRevision, trackAdminRequest } from '../../app/providers/queryClient'
import { ApiHttpError, isUnauthorized } from '../../services/api/errors'
import { orderWrites } from '../../utils/adminOrder'
import { categoriesQuery } from '../categories/categoryQueries'
import { clearCover, getGallery, selectCover, writeOrder } from '../media/media.api'
import { mediaErrorMessage } from '../media/mediaErrors'
import { mediaLimits } from '../media/mediaContract'
import { refreshMedia } from '../media/mediaQueries'
import type { useUploadQueue } from '../media/useUploadQueue'
import type { Project } from './projectContract'
import { projectErrorMessage } from './projectErrors'
import { createInput, projectFormValues, updateInput } from './projectForm'
import type { ProjectFormValues } from './projectForm'
import { projectKeys } from './projectQueries'
import { getProject } from './projects.api'
import { useProjectMutation } from './useProjectMutation'

export class CreationInterrupted extends Error {}

export type CreationIntent = 'draft' | 'publish'
type SaveOptions = {
  values: ProjectFormValues
  intent: CreationIntent
  coverId?: string
  saved: (project: Project) => void
  showGallery: () => void
}

function uncertainCreation(error: unknown) {
  return !(error instanceof ApiHttpError) || error.status >= 500 || error.status === 408 ||
    error.code === 'PROJECT_CREATE_ID_CONFLICT'
}

export function useProjectCreation(queue: ReturnType<typeof useUploadQueue>) {
  const client = useQueryClient()
  const projects = useProjectMutation()
  const [requestId] = useState(() => crypto.randomUUID())
  const current = useRef<Project | undefined>(undefined)
  const active = useRef<AbortController>(null)
  const attempted = useRef(false)
  const [project, setProject] = useState<Project>()
  const [phase, setPhase] = useState<string>()
  const [publicationUnconfirmed, setPublicationUnconfirmed] = useState(false)

  useEffect(() => () => { active.current?.abort() }, [])

  const mutation = useMutation({
    mutationKey: [...projectKeys.writes, 'integrated-create'],
    gcTime: 0,
    networkMode: 'always',
    mutationFn: async (options: SaveOptions) => {
      const controller = active.current
      if (!controller) throw new CancelledError()
      const { signal } = controller
      const revision = adminCacheRevision(client)
      const { values, intent, coverId, saved, showGallery } = options

      function checkSession() {
        if (signal.aborted || revision !== adminCacheRevision(client)) throw new CancelledError()
      }

      function remember(value: Project) {
        checkSession()
        current.current = value
        setProject(value)
        client.setQueryData(projectKeys.detail(value.id), value)
        return value
      }

      async function refreshProjectLists(published = false) {
        await Promise.all([
          client.invalidateQueries({ queryKey: projectKeys.lists }),
          client.invalidateQueries({ queryKey: categoriesQuery.queryKey }),
          ...(published ? [
            client.invalidateQueries({ queryKey: ['public', 'projects'] }),
            client.invalidateQueries({ queryKey: ['public', 'categories'] }),
            client.invalidateQueries({ queryKey: ['public', 'home'] }),
          ] : []),
        ])
        checkSession()
      }

      async function verifyDraft() {
        setPhase('Conferindo o rascunho…')
        try {
          const found = remember(await getProject(requestId, signal))
          await refreshProjectLists()
          return found
        } catch (failure) {
          checkSession()
          if (failure instanceof ApiHttpError && failure.status === 404) return undefined
          throw failure
        }
      }

      const original = current.current
      let draft = original
      if (!draft && attempted.current) draft = await verifyDraft()

      if (!draft) {
        setPhase('Criando projeto…')
        attempted.current = true
        try {
          const created = await projects.run({ kind: 'create', input: { ...createInput(values), clientId: requestId } })
          if (!created) throw new CreationInterrupted('Não foi possível confirmar a criação.')
          draft = remember(created)
        } catch (failure) {
          checkSession()
          if (!uncertainCreation(failure)) throw failure
          draft = await verifyDraft()
          if (!draft) throw new CreationInterrupted('A criação ainda não foi confirmada. A próxima tentativa conferirá o mesmo projeto.')
        }
      }

      if (publicationUnconfirmed) {
        setPhase('Conferindo a publicação…')
        draft = remember(await getProject(draft.id, signal))
        setPublicationUnconfirmed(false)
        if (draft.status === 'PUBLISHED') {
          await refreshProjectLists(true)
          return draft
        }
      } else if (original) {
        setPhase('Conferindo o rascunho…')
        draft = remember(await getProject(original.id, signal))
      }
      if (draft.status !== 'DRAFT') {
        throw new CreationInterrupted('O estado do projeto mudou. Abra a edição para conferir antes de continuar.')
      }

      const input = updateInput({ ...values, slug: values.slug || draft.slug }, projectFormValues(original ?? draft), true)
      if (Object.keys(input).length) {
        setPhase('Salvando informações…')
        const updated = await projects.run({ kind: 'update', project: draft, input })
        if (updated) draft = remember(updated)
      }
      saved(draft)

      const ids = queue.rows.map(({ id }) => id)
      if (ids.length) {
        setPhase('Enviando imagens…')
        showGallery()
        const complete = await queue.send(draft)
        checkSession()
        if (!complete) throw new CreationInterrupted('O rascunho foi salvo. Confira a fila de imagens antes de continuar.')

        setPhase('Organizando galeria…')
        const gallery = await getGallery(draft.id, signal)
        checkSession()
        const byId = new Map(gallery.map((image) => [image.id, image]))
        const proposed = ids.flatMap((id) => {
          const image = byId.get(id)
          return image ? [image] : []
        })
        if (gallery.length !== ids.length || proposed.length !== ids.length) {
          throw new CreationInterrupted('A galeria mudou em outra operação. Abra a edição do rascunho para conferi-la.')
        }
        const changes = orderWrites(gallery, proposed)
        if (changes.length > mediaLimits.reorderItems) {
          throw new CreationInterrupted('Há muitas posições alteradas. Abra a galeria do rascunho para ordenar em partes.')
        }
        if (changes.length) {
          try {
            await writeOrder(draft.id, changes)
          } catch (failure) {
            checkSession()
            if (isUnauthorized(failure)) throw failure
            throw new CreationInterrupted('Não foi possível salvar a ordem. ' + mediaErrorMessage(failure))
          }
          checkSession()
          const ordered = await getGallery(draft.id, signal)
          checkSession()
          if (ordered.length !== ids.length || ordered.some(({ id }, index) => id !== ids[index])) {
            throw new CreationInterrupted('A ordem da galeria mudou. Confira as imagens e tente novamente.')
          }
        }

        const previousCover = gallery.find(({ isCover }) => isCover)?.id
        if (coverId !== previousCover) {
          setPhase('Definindo capa…')
          try {
            if (coverId) await selectCover(draft.id, coverId)
            else if (previousCover) await clearCover(draft.id)
          } catch (failure) {
            checkSession()
            if (isUnauthorized(failure)) throw failure
            throw new CreationInterrupted('Não foi possível salvar a capa. ' + mediaErrorMessage(failure))
          }
          checkSession()
        }
        await refreshMedia(client, draft)
        checkSession()
      }

      if (intent === 'publish') {
        setPhase('Publicando projeto…')
        try {
          const published = await projects.run({ kind: 'status', action: 'publish', project: draft })
          if (!published) throw new CreationInterrupted('A publicação ainda não foi confirmada.')
          return remember(published)
        } catch (failure) {
          checkSession()
          if (isUnauthorized(failure)) throw failure
          setPublicationUnconfirmed(true)
          setPhase('Conferindo a publicação…')
          let actual: Project
          try {
            actual = remember(await getProject(draft.id, signal))
          } catch (lookupError) {
            checkSession()
            if (isUnauthorized(lookupError)) throw lookupError
            throw new CreationInterrupted('A publicação ainda não foi confirmada. Consulte novamente antes de continuar.')
          }
          setPublicationUnconfirmed(false)
          if (actual.status === 'PUBLISHED') {
            await refreshProjectLists(true)
            return actual
          }
          if (actual.status === 'DRAFT') {
            throw new CreationInterrupted('O projeto continua como rascunho. ' + projectErrorMessage(failure))
          }
          throw new CreationInterrupted('O estado do projeto mudou. Abra a edição para conferi-lo.')
        }
      }
      return draft
    },
  })

  async function run(options: SaveOptions) {
    if (active.current) throw new CancelledError()
    const controller = new AbortController()
    const untrack = trackAdminRequest(client, controller)
    active.current = controller
    try {
      const result = await mutation.mutateAsync(options)
      if (controller.signal.aborted) throw new CancelledError()
      return result
    } finally {
      active.current = null
      untrack()
      if (!controller.signal.aborted) {
        setPhase(undefined)
        mutation.reset()
      }
    }
  }

  return { project, phase, pending: mutation.isPending, publicationUnconfirmed, run }
}
