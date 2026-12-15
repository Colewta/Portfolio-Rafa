import type { FieldValues, Path, PathValue, UseFormReturn } from 'react-hook-form'

export function resetSavedFields<T extends FieldValues>(
  form: Pick<UseFormReturn<T>, 'getValues' | 'reset' | 'setValue'>,
  submitted: T,
  saved: T,
) {
  const current = form.getValues()
  form.reset(saved)
  for (const field of Object.keys(submitted) as Path<T>[]) {
    if (current[field] !== submitted[field]) {
      form.setValue(field, current[field] as PathValue<T, typeof field>, { shouldDirty: true })
    }
  }
}
