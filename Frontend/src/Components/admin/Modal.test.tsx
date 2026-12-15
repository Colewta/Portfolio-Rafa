import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

function show() {
  const close = vi.fn()
  render(<Modal title="Novo registro" open onClose={close}><label>Nome<input /></label></Modal>)
  const dialog = screen.getByRole('dialog')
  vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
    left: 100, top: 100, right: 400, bottom: 400, x: 100, y: 100, width: 300, height: 300,
    toJSON: () => ({}),
  })
  return { close, dialog, field: screen.getByRole('textbox') }
}

const pointer = (x: number, y: number, pointerType = 'mouse', pointerId = 1) =>
  ({ pointerId, isPrimary: true, button: 0, clientX: x, clientY: y, pointerType })

describe('Fechamento do modal', () => {
  it.each(['mouse', 'touch'])('aceita clique no backdrop por %s', (type) => {
    const { close, dialog } = show()
    fireEvent.pointerDown(dialog, pointer(80, 80, type))
    fireEvent.pointerUp(dialog, pointer(84, 81, type))
    fireEvent.click(dialog)
    expect(close).toHaveBeenCalledOnce()
  })

  it('protege o clique dentro e a seleção de texto que termina fora', () => {
    const { close, dialog, field } = show()
    fireEvent.change(field, { target: { value: 'Descrição editada' } })
    fireEvent.pointerDown(field, pointer(120, 120))
    fireEvent.pointerUp(field, pointer(122, 120))
    fireEvent.click(field)
    fireEvent.pointerDown(field, pointer(120, 120))
    fireEvent.pointerMove(dialog, pointer(60, 90))
    fireEvent.pointerUp(dialog, pointer(60, 90))
    fireEvent.click(dialog)
    expect(close).not.toHaveBeenCalled()
    expect(field).toHaveValue('Descrição editada')
  })

  it('mantém aberto quando a interação externa termina dentro, mesmo com captura implícita de toque', () => {
    const { close, dialog } = show()
    fireEvent.pointerDown(dialog, pointer(80, 80, 'touch'))
    fireEvent.pointerUp(dialog, pointer(120, 120, 'touch'))
    fireEvent.click(dialog)
    expect(close).not.toHaveBeenCalled()
  })

  it('ignora arraste que volta ao ponto inicial, ponteiros distintos e pointercancel', () => {
    const { close, dialog } = show()
    fireEvent.pointerDown(dialog, pointer(40, 40))
    fireEvent.pointerMove(dialog, pointer(39, 70))
    fireEvent.pointerUp(dialog, pointer(41, 40))
    fireEvent.click(dialog)
    fireEvent.pointerDown(dialog, pointer(40, 40))
    fireEvent.pointerUp(dialog, pointer(40, 40, 'touch', 2))
    fireEvent.click(dialog)
    fireEvent.pointerDown(dialog, pointer(40, 40))
    fireEvent.pointerCancel(dialog, pointer(40, 40))
    fireEvent.pointerUp(dialog, pointer(40, 40))
    fireEvent.click(dialog)
    expect(close).not.toHaveBeenCalled()
  })

  it('encaminha Escape ao mecanismo de fechamento', () => {
    const { close, dialog } = show()
    const event = new Event('cancel', { cancelable: true })
    fireEvent(dialog, event)
    expect(close).toHaveBeenCalledOnce()
    expect(event.defaultPrevented).toBe(true)
  })
})
