export type OrderSnapshot = { id: string; sortOrder: number }

export function orderUnchanged<T extends OrderSnapshot>(previous: T[], current: T[], tieBreak?: (item: T) => string) {
  return previous.length === current.length &&
    previous.every((item, index) => current[index].id === item.id && current[index].sortOrder === item.sortOrder &&
      (!tieBreak || tieBreak(item) === tieBreak(current[index])))
}

export function orderWrites<T extends OrderSnapshot>(previous: T[], proposed: T[], tieBreak = (item: T) => item.id) {
  const slots = proposed.map((item, index) => ({ id: item.id, sortOrder: previous[index].sortOrder }))
  // Preserve as prioridades existentes sempre que o desempate da API mantiver a sequência solicitada.
  const needsUniqueOrder = slots.some(({ sortOrder }, index) =>
    index > 0 && slots[index - 1].sortOrder === sortOrder && tieBreak(proposed[index - 1]) > tieBreak(proposed[index]),
  )
  const priorities = needsUniqueOrder ? slots.map(({ id }, index) => ({ id, sortOrder: index })) : slots
  const existing = new Map(previous.map(({ id, sortOrder }) => [id, sortOrder]))
  return priorities.filter(({ id, sortOrder }) => existing.get(id) !== sortOrder)
}
