// Evento de ponteiro pros testes: o PointerEvent do jsdom não leva a posição, então é um MouseEvent
// com o dedo (ou o mouse) posto à mão.
import { fireEvent } from '@testing-library/react'

export interface PointerInit { clientX?: number; clientY?: number; pointerType?: 'mouse' | 'touch' | 'pen'; pointerId?: number; button?: number }

/** Solta `pointerdown`, `pointermove`, `pointerup` ou `pointercancel` em `el`; falso se alguém segurou o evento. */
export function pointer(el: Element, type: 'down' | 'move' | 'up' | 'cancel', { pointerType = 'mouse', pointerId = 1, ...init }: PointerInit = {}): boolean {
  const e = new MouseEvent(`pointer${type}`, { bubbles: true, cancelable: true, ...init })
  Object.defineProperties(e, { pointerId: { value: pointerId }, pointerType: { value: pointerType } })
  return fireEvent(el, e)
}
