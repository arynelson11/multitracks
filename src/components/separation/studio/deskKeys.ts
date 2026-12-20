// Atalhos de teclado da mesa da Separação (plano de 2026-12-20): Espaço toca e pausa; Enter e Home
// voltam ao começo; End vai pro fim; C liga o loop; K, o click; M e S, o mudo e o solo da faixa
// escolhida; as setas trocam de faixa e andam de compasso; + e - dão zoom; Z mostra a música inteira;
// Esc fecha a ferramenta.
import { useEffect, useLayoutEffect, useRef } from 'react'

export type DeskKeyAction =
  | 'toggle' | 'start' | 'end' | 'loop' | 'click' | 'mute' | 'solo' | 'fit' | 'escape'
  | 'trackUp' | 'trackDown' | 'barBack' | 'barForward' | 'zoomIn' | 'zoomOut'

type DeskKeyEvent = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'isComposing' | 'defaultPrevented'> & { target: EventTarget | null }

const KEYS: Readonly<Record<string, DeskKeyAction>> = {
  ' ': 'toggle', enter: 'start', home: 'start', end: 'end', c: 'loop', k: 'click', m: 'mute', s: 'solo', z: 'fit', escape: 'escape',
  arrowup: 'trackUp', arrowdown: 'trackDown', arrowleft: 'barBack', arrowright: 'barForward', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut', _: 'zoomOut',
}
/** Segurar a tecla repete só o que anda aos poucos. */
const REPEATS = new Set<DeskKeyAction>(['trackUp', 'trackDown', 'barBack', 'barForward', 'zoomIn', 'zoomOut'])
/** Teclas de quem anda com elas: volume, pan, lente, opção de um seletor. */
const OWN_KEYS = new Set(['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'home', 'end'])

const MODAL = 'dialog, [aria-modal="true"]'
const TEXT = 'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select, [contenteditable]:not([contenteditable="false"])'
const WALKS = 'input[type="range"], [role="slider"], [role="radio"], [role="tab"], [role="option"], [role="menuitem"]'
/** Quem aperta no Enter. */
const PRESSES = 'button, a[href], summary, [role="button"]'

/** O que a tecla faz na mesa; nulo quando ela é de quem está com o foco, ou de ninguém. */
export function deskKeyAction(e: DeskKeyEvent): DeskKeyAction | null {
  if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return null
  const key = e.key.toLowerCase()
  const action = Object.hasOwn(KEYS, key) ? KEYS[key] : null
  if (!action) return null
  const target = e.target instanceof Element ? e.target : null
  if (target?.closest(MODAL)) return null
  if (action === 'escape') return action
  if (target?.closest(TEXT)) return null
  if (OWN_KEYS.has(key) && target?.closest(WALKS)) return null
  if (key === 'enter' && target?.closest(PRESSES)) return null
  return action
}

/** Escuta o teclado enquanto `enabled`. `run` devolve falso quando a tecla não serviu pra nada agora. */
export function useDeskKeys(run: (action: DeskKeyAction) => boolean | void, enabled: boolean): void {
  const latest = useRef(run)
  useLayoutEffect(() => { latest.current = run })
  useEffect(() => {
    if (!enabled) return
    const down = (e: KeyboardEvent) => {
      const action = deskKeyAction(e)
      if (!action) return
      // Segurada, a tecla não repete a ação, mas também não rola a página (o Espaço rolaria).
      if (e.repeat && !REPEATS.has(action)) e.preventDefault()
      else if (latest.current(action) !== false) e.preventDefault()
    }
    // O Espaço é sempre tocar e pausar, mesmo com um botão em foco (o Enter aperta o botão).
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ' && e.target instanceof Element && e.target.closest(PRESSES) && !e.target.closest(MODAL)) e.preventDefault()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [enabled])
}
