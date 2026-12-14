import { projectListPath } from '../projects/projectFilters'

export function associatedProjects(slug: string) {
  return projectListPath('?' + new URLSearchParams({ category: slug }))
}
