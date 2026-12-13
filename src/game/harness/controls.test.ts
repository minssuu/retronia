import { expect, it, vi } from 'vitest'
import { controls } from './controls'

it('cancels a captured finger on exit without reactivating it or disturbing another finger', () => {
  const stick = document.createElement('div')
  const buttons = document.createElement('div')
  const send = vi.fn()
  const cleanup = controls(stick, buttons, send)
  const jump = buttons.querySelector('button')!
  for (const el of [stick, jump]) {
    el.setPointerCapture = vi.fn()
    el.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100)
  }
  function pointer(el: HTMLElement, type: string, pointerId: number, clientX: number) {
    el.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, clientY: 50 }), { pointerId }))
  }
  pointer(stick, 'pointerdown', 1, 25)
  pointer(jump, 'pointerdown', 2, 50)
  pointer(stick, 'pointermove', 1, -5)
  pointer(stick, 'pointermove', 1, 25)
  pointer(jump, 'pointermove', 2, 102)
  pointer(jump, 'pointerup', 2, 50)
  cleanup()
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight' }))
  expect(send.mock.calls.map(([cmd]) => cmd)).toEqual([
    { kind: 'axis', x: -0.5, y: 0 },
    { kind: 'button', button: 'jump', phase: 'press' },
    { kind: 'axis', x: 0, y: 0 },
    { kind: 'button', button: 'jump', phase: 'cancel' },
  ])
})
