import { useRef } from 'react'
import type React from 'react'
import { Columns3, Guitar, ListMusic, StickyNote } from 'lucide-react'
import { cx } from '../ui'
import { Icon } from '../stage/icons'
import { FOLLOWER_VIEWS } from './prefs'
import type { FollowerViewId } from './prefs'

export interface ViewTabsProps {
  /** Base dos ids: a aba é `${id}-aba-<visão>` e o painel é `${id}-painel`. */
  id: string
  value: FollowerViewId
  onChange(view: FollowerViewId): void
  /** As Anotações mudaram desde a última vez que a pessoa abriu. */
  unreadNotes: boolean
  /** Repetições que faltam da seção em loop: aparece na aba SEÇÃO, em qualquer visão. Nulo sem loop. */
  loop: number | 'infinite' | null
  className?: string
}

const ICON = 'size-5'
const TABS: Record<FollowerViewId, { label: string; icon: React.ReactNode }> = {
  section: { label: 'SEÇÃO', icon: <Columns3 aria-hidden="true" className={ICON} /> },
  lyrics: { label: 'LETRA', icon: <Icon name="lyrics" className={ICON} /> },
  chords: { label: 'CIFRA', icon: <Guitar aria-hidden="true" className={ICON} /> },
  setlist: { label: 'REPERTÓRIO', icon: <ListMusic aria-hidden="true" className={ICON} /> },
  notes: { label: 'ANOTAÇÕES', icon: <StickyNote aria-hidden="true" className={ICON} /> },
}

const LIST = 'mx-auto flex max-w-3xl gap-[3px] rounded-ps-xl bg-ps-s1 p-[3px] inset-ring inset-ring-ps-line short:h-full short:flex-col'
// Cada aba tem pelo menos a largura do texto e as cinco dividem a sobra: cabem numa linha em 360 px.
const TAB =
  'relative flex min-h-[50px] min-w-ps-touch shrink-0 grow basis-auto flex-col items-center justify-center gap-1 rounded-ps-lg px-1 text-ps-sm leading-none font-extrabold tracking-[0.02em] whitespace-nowrap select-none transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or short:min-h-ps-touch short:basis-0 short:px-2.5'
const TAB_IDLE = 'text-ps-mut active:text-ps-bone'
const TAB_ON = 'bg-ps-or-soft text-ps-or inset-ring inset-ring-ps-or-line'

/**
 * Troca de visão do celular da banda, igual pra quem segue e pra quem controla: embaixo, ao alcance do
 * polegar (com o celular deitado, na lateral direita). Só muda a tela de quem tocou: nenhuma aba manda
 * comando pro computador. O ponto âmbar avisa que as Anotações mudaram; o selo laranja na SEÇÃO, que
 * uma parte está repetindo (o número que falta, ou sem parar).
 */
export function ViewTabs({ id, value, onChange, unreadNotes, loop, className }: ViewTabsProps) {
  const refs = useRef<Partial<Record<FollowerViewId, HTMLButtonElement | null>>>({})
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const n = FOLLOWER_VIEWS.length
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n
        : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (to === null) return
    e.preventDefault()
    onChange(FOLLOWER_VIEWS[to])
    refs.current[FOLLOWER_VIEWS[to]]?.focus()
  }
  return (
    <nav aria-label="O que mostrar na tela" className={className}>
      <div role="tablist" aria-label="O que mostrar na tela" className={LIST}>
        {FOLLOWER_VIEWS.map((view, i) => {
          const on = view === value
          const { label, icon } = TABS[view]
          return (
            <button
              key={view}
              ref={(el) => { refs.current[view] = el }}
              id={`${id}-aba-${view}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${id}-painel`}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(view)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cx(TAB, on ? TAB_ON : TAB_IDLE)}
            >
              <span className="relative">
                {icon}
                {view === 'notes' && unreadNotes && (
                  <span data-novo="" className="absolute -top-1 -right-1.5 size-2.5 rounded-full bg-ps-alert ring-2 ring-ps-s1" />
                )}
                {view === 'section' && loop !== null && (
                  <span data-repeticao="" aria-hidden="true" className="ps-num absolute -top-2 -right-3.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ps-or px-1 text-ps-sm leading-none font-extrabold text-ps-on-or ring-2 ring-ps-s1">
                    {loop === 'infinite' ? <Icon name="inf" className="size-3 stroke-3" /> : loop}
                  </span>
                )}
              </span>
              {label}
              {view === 'section' && loop !== null && (
                <span className="sr-only">{loop === 'infinite' ? ', repetindo sem parar' : loop === 1 ? ', falta 1 repetição' : `, faltam ${loop} repetições`}</span>
              )}
              {view === 'notes' && unreadNotes && <span className="sr-only">, com novidade</span>}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
