import { useEffect, useRef, useState } from 'react'
import { isCancelledError, useQuery } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { CircleUserRound, Globe2 } from 'lucide-react'
import { useAdminFeedback } from '../../Components/admin/adminFeedback'
import { Alert } from '../../Components/admin/Alert'
import { resetSavedFields } from '../../utils/resetSavedFields'
import base from '../../styles/admin.module.css'
import controls from '../projects/components/ProjectFilters.module.css'
import { ProjectFailure, ProjectHeader, ProjectLoading } from '../projects/components/ProjectDisplay'
import { availability, availabilityLabels } from './contract'
import type { Profile, Singleton, SiteSettings, WriteFields } from './contract'
import { editors, editorSchemas, valuesFor } from './editorDefinition'
import { institutionalError } from './institutionalErrors'
import { profileQuery, siteQuery } from './queries'
import { useInstitutionalMutation } from './useInstitutionalMutation'
import { useInstitutionalGuard } from './useInstitutionalGuard'
import { UnsavedDialog } from './UnsavedDialog'
import styles from './institutional.module.css'

function ProfilePreview({ fields }: { fields: Record<string, string | undefined> }) {
  return (
    <section className={styles.profilePreview} aria-label="Prévia da identificação profissional">
      <span className={styles.previewIcon}><CircleUserRound size={29} aria-hidden="true" /></span>
      <div>
        <strong>{fields.displayName?.trim() || 'Nome de apresentação'}</strong>
        {fields.professionalTitle?.trim() && <p>{fields.professionalTitle.trim()}</p>}
        <span>Prévia da identificação profissional</span>
      </div>
    </section>
  )
}

function SeoPreview({ fields, profileName }: { fields: Record<string, string | undefined>; profileName?: string | null }) {
  const name = fields.siteName?.trim() || profileName
  const title = fields.seoTitle?.trim() || name
  const description = fields.seoDescription?.trim() || fields.siteDescription?.trim()
  return (
    <aside className={styles.seoPreview} aria-label="Prévia de resultado de pesquisa">
      <h3>Prévia de resultado de pesquisa</h3>
      <p className={styles.siteIdentity}><Globe2 size={19} aria-hidden="true" /> {name || 'Nome do site'} · Domínio ainda não configurado</p>
      <p className={styles.seoTitle}>{title || 'Título do resultado'}</p>
      {description && <p className={styles.previewText}>{description}</p>}
      <p className={styles.previewNote}>Simulação editorial. Mecanismos de busca podem exibir títulos e descrições diferentes.</p>
    </aside>
  )
}

type Values = Record<string, string>

function SingletonForm({ resource, data, profileName }: {
  resource: Singleton
  data: Profile | SiteSettings
  profileName?: string | null
}) {
  const config = editors[resource]
  const mutation = useInstitutionalMutation(resource)
  const notify = useAdminFeedback()
  const [error, setError] = useState<string>()
  const submitting = useRef(false)
  const form = useForm<Values>({
    resolver: zodResolver(editorSchemas[resource]),
    defaultValues: valuesFor(resource, data),
  })
  const { register, control, reset, handleSubmit, formState: { isDirty, defaultValues, errors, isSubmitting } } = form
  const fields = useWatch({ control })
  const pending = isSubmitting || mutation.pending
  const blocker = useInstitutionalGuard(isDirty || pending)
  const location = useLocation()

  useEffect(() => {
    if (resource !== 'site' || !location.hash.startsWith('#site-')) return
    const heading = document.getElementById(location.hash.slice(1))
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView?.({ block: 'start' })
  }, [location.hash, location.key, resource])

  useEffect(() => {
    if (!isDirty && !pending) reset(valuesFor(resource, data))
  }, [data, isDirty, pending, reset, resource])

  async function save(values: Values, submitted: Values) {
    setError(undefined)
    const changes: WriteFields = {}
    for (const [name, value] of Object.entries(values)) {
      if (value !== (defaultValues?.[name] ?? '').trim()) changes[name] = value || null
    }
    if (!Object.keys(changes).length) {
      resetSavedFields(form, submitted, valuesFor(resource, data))
      return
    }
    try {
      const saved = await mutation.run({ kind: 'singleton', resource, fields: changes })
      if (saved && !('id' in saved)) resetSavedFields(form, submitted, valuesFor(resource, saved))
      notify('Alterações salvas.')
    } catch (failure) {
      if (!isCancelledError(failure)) setError(institutionalError(failure))
    }
  }

  return (
    <>
      {resource === 'profile' ? <ProfilePreview fields={fields} /> : (
        <nav aria-label="Seções do conteúdo do site" className={styles.sectionsNav}>
          {config.sections.map((section) => <Link to={'#site-' + section.id} preventScrollReset key={section.id}>{section.title}</Link>)}
        </nav>
      )}
      <form noValidate className={styles.editor} onSubmit={(event) => {
        event.preventDefault()
        if (submitting.current || !isDirty) return
        submitting.current = true
        const submitted = form.getValues()
        void handleSubmit((values) => save(values, submitted))(event).finally(() => { submitting.current = false })
      }}>
        <fieldset className={styles.editorFields}>
          <legend className={styles.srOnly}>{config.title}</legend>
          {config.sections.map((section) => (
            <section className={styles.fieldSection} aria-labelledby={resource + '-' + section.id}
              key={section.id}>
              <h2 id={resource + '-' + section.id} tabIndex={resource === 'site' ? -1 : undefined}>{section.title}</h2>
              {section.note && <p className={styles.hint}>{section.note}</p>}
              <div className={styles.fieldGrid}>
                {section.fields.map((field) => {
                  const invalid = errors[field.name]
                  const inputId = resource + '-' + field.name
                  const help = field.hint || field.guidance
                  const props = {
                    ...register(field.name),
                    id: inputId,
                    className: controls.control,
                    'aria-invalid': Boolean(invalid),
                    'aria-describedby': [help && inputId + '-help', invalid && inputId + '-error'].filter(Boolean).join(' ') || undefined,
                  }
                  return (
                    <div key={field.name} className={field.kind === 'textarea' ? styles.fullField : styles.field}>
                      <label htmlFor={inputId}>{field.label}</label>
                      {field.kind === 'availability' ? (
                        <select {...props}>{availability.map((value) => <option key={value} value={value}>{availabilityLabels[value]}</option>)}</select>
                      ) : field.kind === 'textarea' ? (
                        <textarea {...props} rows={field.rows ?? 3} maxLength={field.limit} />
                      ) : <input {...props} type={field.kind ?? 'text'} maxLength={field.limit} />}
                      {help && <p id={inputId + '-help'} className={styles.hint}>{help}</p>}
                      {field.guidance && <p className={styles.hint}>{(fields[field.name] ?? '').length} de {field.limit} caracteres</p>}
                      {invalid && <p id={inputId + '-error'} className={styles.error}>{invalid.message}</p>}
                    </div>
                  )
                })}
              </div>
              {resource === 'site' && section.id === 'home' && (fields.heroTitle?.trim() || fields.heroSubtitle?.trim()) && (
                <aside className={styles.textPreview} aria-label="Prévia editorial da abertura">
                  <small>Prévia editorial da abertura</small>
                  {fields.heroTitle && <strong>{fields.heroTitle}</strong>}
                  {fields.heroSubtitle && <p>{fields.heroSubtitle}</p>}
                </aside>
              )}
              {resource === 'site' && section.id === 'contato' && (fields.contactTitle?.trim() || fields.contactDescription?.trim()) && (
                <aside className={styles.textPreview} aria-label="Prévia editorial de contato">
                  <small>Prévia editorial de contato</small>
                  {fields.contactTitle && <strong>{fields.contactTitle}</strong>}
                  {fields.contactDescription && <p>{fields.contactDescription}</p>}
                </aside>
              )}
              {resource === 'site' && section.id === 'seo' && <SeoPreview fields={fields} profileName={profileName} />}
            </section>
          ))}
        </fieldset>
        {error && <Alert>{error}</Alert>}
        <div className={styles.saveBar}>
          <div>
            {isDirty && <strong role="status">Alterações ainda não salvas</strong>}
            <p>Os dados públicos são atualizados ao salvar.</p>
          </div>
          {isDirty && (
            <button type="button" className={base.button + ' ' + base.secondary} disabled={pending} onClick={() => {
              reset(valuesFor(resource, data))
              setError(undefined)
            }}>Descartar alterações</button>
          )}
          <button type="submit" className={base.button} disabled={pending}>
            {pending ? 'Salvando…' : 'Salvar alterações'}
          </button>
        </div>
      </form>
      <UnsavedDialog blocker={blocker} pending={pending} />
    </>
  )
}

export default function SingletonPage({ resource }: { resource: Singleton }) {
  const config = editors[resource]
  const profile = useQuery({ ...profileQuery, staleTime: 20_000 })
  const site = useQuery({ ...siteQuery, enabled: resource === 'site' })
  const query = resource === 'profile' ? profile : site

  return (
    <>
      <ProjectHeader title={config.title} description={config.description} />
      {resource === 'site' && <p className={styles.previewNote}>As prévias auxiliam a edição. O frontend público define a aparência do portfólio.</p>}
      {query.isPending && <ProjectLoading label="Carregando conteúdo…" />}
      {query.isError && <ProjectFailure message={institutionalError(query.error, 'Não foi possível carregar o conteúdo.')}
        retry={() => void query.refetch()} busy={query.isFetching} />}
      {query.data && <SingletonForm key={resource} resource={resource} data={query.data} profileName={profile.data?.displayName} />}
    </>
  )
}
