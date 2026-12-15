import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { AdminFeedbackProvider } from './AdminFeedbackProvider'
import { useAdminFeedback } from './adminFeedback'

function Save() {
  const notify = useAdminFeedback()
  return <button type="button" onClick={() => notify('Alterações salvas.')}>Salvar</button>
}

it('anuncia sucesso temporário sem alterar o botão e renova o prazo após novo sucesso', () => {
  vi.useFakeTimers()
  try {
    render(<AdminFeedbackProvider><Save /></AdminFeedbackProvider>)
    const button = screen.getByRole('button', { name: 'Salvar' })
    fireEvent.click(button)
    expect(screen.getByRole('status')).toHaveTextContent('Alterações salvas.')
    expect(button).toBeEnabled()
    act(() => vi.advanceTimersByTime(3000))
    fireEvent.click(button)
    act(() => vi.advanceTimersByTime(3999))
    expect(screen.getByRole('status')).toBeVisible()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByRole('status')).toBeNull()
    expect(button).toBeEnabled()
  } finally {
    vi.useRealTimers()
  }
})
