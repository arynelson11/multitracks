import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../../ui'
import { trapTab } from '../../ui/focusables'
import { KEY_COPY, KEYS } from '../toolsCopy'

export interface KeyPickerProps {
  open: boolean
  /** O botão TOM: o balão fica preso nele, e o foco volta pra ele. */
  anchorRef: RefObject<HTMLElement | null>
  value: string
  onPick(key: string): void
  onClose(): void
}

const COLUMNS = 4
/** Distância do botão e da borda da janela. */
const GAP = 8
/** Quantas notas cada tecla anda. */
const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }

const NOTE =
  'ps-num h-ps-touch rounded-ps-md text-[14px] font-bold inset-ring transition-[box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'
const NOTE_OFF = 'bg-ps-s2 text-ps-bone inset-ring-ps-line hover:inset-ring-ps-line-2'
const NOTE_ON = 'bg-ps-or-soft text-ps-or inset-ring-ps-or-line'

/** As 12 notas num balão preso ao botão TOM. Esc e toque fora fecham. */
export function KeyPicker({ open, ...rest }: KeyPickerProps) {
  return open ? createPortal(<Balloon {...rest} />, document.body) : null
}

function Balloon({ anchorRef, value, onPick, onClose }: Omit<KeyPickerProps, 'open'>) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useLayoutEffect(() => { closeRef.current = onClose })

  useLayoutEffect(() => {
    const el = ref.current
    const anchor = anchorRef.current
    if (!el) return
    // Embaixo do botão, alinhado pela direita dele e dentro da janela; sem espaço embaixo, em cima.
    const place = () => {
      const r = anchor?.getBoundingClientRect()
      if (!r) return
      const below = r.bottom + GAP
      const top = below + el.offsetHeight > window.innerHeight - GAP ? Math.max(GAP, r.top - GAP - el.offsetHeight) : below
      el.style.left = `${Math.max(GAP, Math.min(r.right - el.offsetWidth, window.innerWidth - el.offsetWidth - GAP))}px`
      el.style.top = `${top}px`
    }
    place()
    window.addEventListener('resize', place)
    const now = el.querySelector<HTMLElement>('[aria-pressed="true"]') ?? el.querySelector<HTMLElement>('button')
    now?.focus({ preventScroll: true })
    return () => {
      window.removeEventListener('resize', place)
      // Só devolve o foco que ainda é do balão: quem já foi pra outro lugar fica lá.
      const focused = document.activeElement
      if (!focused || focused === document.body || el.contains(focused)) anchor?.focus({ preventScroll: true })
    }
  }, [anchorRef])

  useEffect(() => {
    // Na captura da `window`: o Esc é do balão, e não chega no painel nem nos atalhos por baixo.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return
      e.preventDefault()
      e.stopPropagation()
      closeRef.current()
    }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      // O toque no próprio botão é dele: ele mesmo abre e fecha.
      if (!ref.current?.contains(target) && !anchorRef.current?.contains(target)) closeRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onDown, true)
    }
  }, [anchorRef])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // As teclas daqui não são atalhos da tela (Espaço toca, setas trocam de faixa).
    e.stopPropagation()
    trapTab(e, e.currentTarget)
    const notes = [...e.currentTarget.querySelectorAll<HTMLElement>('button')]
    const at = notes.findIndex((n) => n === document.activeElement)
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? notes.length - 1 : e.key in STEPS ? at + STEPS[e.key] : null
    if (to === null) return
    e.preventDefault()
    notes[to]?.focus()
  }

  return (
    <div
      ref={ref} role="dialog" aria-label={KEY_COPY.title} data-key-picker="" onKeyDown={onKeyDown}
      className="fixed z-[110] grid grid-cols-[repeat(4,46px)] gap-[5px] rounded-ps-xl bg-ps-pop p-2.5 font-ps-sans text-ps-bone shadow-ps-pop inset-ring inset-ring-ps-line-2"
    >
      {KEYS.map((k) => (
        <button key={k} type="button" aria-pressed={k === value} onClick={() => { onPick(k); onClose() }} className={cx(NOTE, k === value ? NOTE_ON : NOTE_OFF)}>{k}</button>
      ))}
    </div>
  )
}
