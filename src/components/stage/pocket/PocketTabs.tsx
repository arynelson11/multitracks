import { useRef } from 'react'
import type React from 'react'
import { Columns3, ListMusic } from 'lucide-react'
import { Led, cx } from '../../ui'
import { Icon } from '../icons'
import type { PocketTab } from './pocketParts'

export interface PocketTabsProps {
  /** Base dos ids: a aba é `${id}-aba-<parte>` e o painel é `${id}-painel`. */
  id: string
  tabs: readonly PocketTab[]
  value: PocketTab
  onChange(tab: PocketTab): void
  /** Algum canal em Solo: quem está noutra aba precisa saber por que o resto calou. */
  solo: boolean
  /** O pad que está tocando (continua tocando com outra aba aberta). */
  pad: string | null
  className?: string
}

const ICON = 'size-5 low:size-[18px] short:[@media(max-height:319.98px)]:size-[18px]'
/** `tour`: o alvo do tutorial, que aponta a aba (a parte dela pode estar fechada). O das seções é a botoeira. */
const TABS: Record<PocketTab, { label: string; icon: React.ReactNode; tour?: string }> = {
  secoes: { label: 'SEÇÕES', icon: <Columns3 aria-hidden="true" className={ICON} /> },
  mixer: { label: 'MIXER', icon: <Icon name="sliders" className={ICON} />, tour: 'mixer' },
  repertorio: { label: 'REPERTÓRIO', icon: <ListMusic aria-hidden="true" className={ICON} />, tour: 'repertorios' },
  pads: { label: 'PADS', icon: <Icon name="pad" className={ICON} />, tour: 'pads' },
  letra: { label: 'LETRA', icon: <Icon name="lyrics" className={ICON} /> },
}

// As mesmas abas do celular da banda (ViewTabs): embaixo no celular em pé, na lateral direita com ele deitado.
// No iPad e na janela larga, o desenho e o nome ficam lado a lado. Deitadas, elas dividem a altura que houver (50 px
// cada no iPhone, uns 38 num Android com a barra do Chrome): a quinta nunca cai embaixo do pé.
const LIST = 'flex gap-[3px] rounded-ps-xl bg-ps-s1 p-[3px] inset-ring inset-ring-ps-line short:h-full short:flex-col'
const TAB =
  'relative flex min-h-[48px] min-w-ps-touch shrink-0 grow basis-auto flex-col items-center justify-center gap-1 rounded-ps-lg px-1 text-ps-sm leading-none font-extrabold tracking-[0.02em] whitespace-nowrap select-none transition-[background-color,color] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or low:min-h-ps-touch low:gap-[3px] max-[349px]:text-ps-micro short:min-h-0 short:basis-0 short:max-[739px]:text-ps-micro short:[@media(max-height:319.98px)]:gap-0.5 group-data-[stage-pocket=pilha]/palco:min-h-ps-touch group-data-[stage-pocket=pilha]/palco:flex-row group-data-[stage-pocket=pilha]/palco:gap-2 group-data-[stage-pocket=lado]/palco:min-h-ps-touch group-data-[stage-pocket=lado]/palco:flex-row group-data-[stage-pocket=lado]/palco:gap-2'
const TAB_IDLE = 'text-ps-mut active:text-ps-bone'
const TAB_ON = 'bg-ps-or-soft text-ps-or inset-ring inset-ring-ps-or-line'

/** Troca de parte do palco de bolso, ao alcance do polegar. Nenhuma aba mexe no som: só na tela. */
export function PocketTabs({ id, tabs, value, onChange, solo, pad, className }: PocketTabsProps) {
  const refs = useRef<Partial<Record<PocketTab, HTMLButtonElement | null>>>({})
  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    const n = tabs.length
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n
        : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (to === null) return
    e.preventDefault()
    onChange(tabs[to])
    refs.current[tabs[to]]?.focus()
  }
  return (
    <div role="tablist" aria-label="Partes do palco" className={cx(LIST, className)}>
      {tabs.map((tab, i) => {
        const on = tab === value
        const { label, icon, tour } = TABS[tab]
        const state = tab === 'mixer' && solo ? ', com canal em solo' : tab === 'pads' && pad !== null ? `, tocando ${pad}` : ''
        return (
          <button
            key={tab} ref={(el) => { refs.current[tab] = el }} id={`${id}-aba-${tab}`} type="button" role="tab" data-pocket-tab={tab}
            data-tour={tour}
            aria-label={state ? `${label}${state}` : undefined} aria-selected={on} aria-controls={`${id}-painel`} tabIndex={on ? 0 : -1}
            onClick={() => onChange(tab)} onKeyDown={(e) => onKeyDown(e, i)} className={cx(TAB, on ? TAB_ON : TAB_IDLE)}
          >
            <span className="relative">
              {icon}
              {/* No canto de fora do desenho, longe do nome: à esquerda vale em pé e com os dois lado a lado. */}
              {tab === 'mixer' && solo && <span data-solo="" className="absolute -top-1.5 -left-1.5 size-2.5 rounded-full bg-ps-solo ring-2 ring-ps-s1" />}
              {tab === 'pads' && pad !== null && <Led state="live" size="sm" className="absolute -top-1.5 -left-1.5" />}
            </span>
            {label}
          </button>
        )
      })}
    </div>
  )
}
