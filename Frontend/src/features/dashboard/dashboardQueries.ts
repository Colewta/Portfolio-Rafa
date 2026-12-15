import { projectsQuery } from '../projects/projectQueries'
import type { ProjectFilters } from '../projects/projectFilters'

const firstPage: ProjectFilters = { page: 1, limit: 1, sort: 'manual' }
const published: ProjectFilters = { ...firstPage, status: 'PUBLISHED' }

export const dashboardQueries = {
  total: projectsQuery(firstPage),
  published: projectsQuery({ ...published, sort: 'newest', limit: 5 }),
  draft: projectsQuery({ ...firstPage, status: 'DRAFT' }),
  archived: projectsQuery({ ...firstPage, status: 'ARCHIVED' }),
  featured: projectsQuery({ ...published, featured: true, limit: 5 }),
}
