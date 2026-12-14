import { expect, it } from 'vitest'
import { adminDestination } from './adminDestination'

it.each([
  [undefined], [123], ['https://outside.example/admin'], ['//outside.example/admin'],
  ['/admin/../../public'], ['/admin/%2e%2e/public'], ['/admin/\\outside.example'],
  ['/admin/login?from=/admin'], ['/admin/%6cogin/'], ['/admin/%'],
])('usa /admin para destino inválido %s', (from) => {
  expect(adminDestination(from)).toBe('/admin')
})

it('preserva uma rota administrativa interna com busca e fragmento', () => {
  expect(adminDestination('/admin/projects?draft=true#recentes')).toBe('/admin/projects?draft=true#recentes')
})
