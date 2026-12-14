import type { ReactNode } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import type { Category } from '../projectContract'
import type { ProjectFormValues } from '../projectForm'
import controls from './ProjectFilters.module.css'
import styles from './ProjectFormFields.module.css'

function Field({ name, label, help, error, children }: {
  name: keyof ProjectFormValues
  label: string
  help?: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      {children}
      {help && <p id={name + '-help'}>{help}</p>}
      {error && <p className={styles.error} id={name + '-error'}>{error}</p>}
    </div>
  )
}

export function ProjectFormFields({ form, categories, creating, slugEditable, busy }: {
  form: UseFormReturn<ProjectFormValues>
  categories: Category[]
  creating: boolean
  slugEditable: boolean
  busy: boolean
}) {
  const { register, formState: { errors } } = form

  function props(name: keyof ProjectFormValues, help = false) {
    const invalid = Boolean(errors[name])
    return {
      ...register(name),
      id: name,
      className: controls.control,
      'aria-invalid': invalid,
      'aria-describedby': [help && name + '-help', invalid && name + '-error'].filter(Boolean).join(' ') || undefined,
    }
  }

  return (
    <fieldset className={styles.fields} disabled={busy}>
      <legend className={styles.srOnly}>Dados do projeto</legend>
      <section className={styles.section} aria-labelledby="project-main-info">
        <h2 id="project-main-info">Informações principais</h2>
        <Field name="title" label="Título" error={errors.title?.message}>
          <input {...props('title')} required maxLength={180} />
        </Field>
        <div className={styles.columns}>
          <Field name="categoryId" label="Categoria" error={errors.categoryId?.message}>
            <select {...props('categoryId')} required>
              <option value="">Selecione uma categoria</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </Field>
          <Field name="slug" label="Slug" error={errors.slug?.message} help={creating
            ? 'Opcional. O endereço é gerado a partir do título.'
            : slugEditable ? 'Identificador da URL pública. Alterá-lo pode invalidar links compartilhados.' : 'O slug pode ser alterado em rascunho.'}>
            <input {...props('slug', true)} readOnly={!slugEditable} maxLength={120} autoCapitalize="none" spellCheck={false} />
          </Field>
        </div>
        <div className={styles.columns}>
          <Field name="location" label="Localização" error={errors.location?.message}>
            <input {...props('location')} maxLength={200} />
          </Field>
          <Field name="year" label="Ano" error={errors.year?.message}>
            <input {...props('year')} inputMode="numeric" maxLength={4} />
          </Field>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="project-description">
        <h2 id="project-description">Descrição do projeto</h2>
        <Field name="summary" label="Resumo" error={errors.summary?.message}>
          <textarea {...props('summary')} rows={3} maxLength={500} />
        </Field>
        <Field name="description" label="Descrição" error={errors.description?.message}>
          <textarea {...props('description')} rows={8} maxLength={16_000} />
        </Field>
      </section>

      <section className={styles.section} aria-labelledby="project-display">
        <h2 id="project-display">Configurações de exibição</h2>
        <label className={styles.checkbox}>
          <input type="checkbox" {...register('featured')} aria-describedby="featured-help" />
          Marcar como destaque
        </label>
        <p id="featured-help" className={styles.hint}>Apenas projetos publicados podem aparecer nos destaques da Home pública.</p>
        <div className={styles.priority}>
          <Field name="sortOrder" label="Prioridade na ordem manual" error={errors.sortOrder?.message}
            help="Números menores aparecem primeiro.">
            <input {...props('sortOrder', true)} inputMode="numeric" maxLength={10} />
          </Field>
        </div>
      </section>
    </fieldset>
  )
}
