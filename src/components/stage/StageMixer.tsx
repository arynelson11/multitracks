import { useEffect, useId, useRef, useState } from 'react'
import type React from 'react'
import { fitStrips } from '../../lib/faderScale'
import type { StageActions, StageChannel, StageClock, StageView } from '../../lib/stageContracts'
import { useTwoTapConfirm } from '../../hooks/useTwoTapConfirm'
import { cx } from '../ui'
import { HeldSongNotice } from '../HeldSongNotice'
import { ChannelStrip } from './ChannelStrip'
import type { StripBeside } from './ChannelStrip'
import { MasterStrip } from './MasterStrip'
import { useExclusiveArm } from './panelDismiss'

export interface StageMixerProps {
  view: Pick<StageView, 'channels' | 'channelEditMode' | 'outputs' | 'click' | 'transition' | 'master' | 'autoPan' | 'family' | 'held'>; actions: StageActions; clock: StageClock
  /**
   * `bolso`: só os canais (o PRINCIPAL mora no pé da tela, e o EDITAR CANAIS, fora daqui), um pouco mais
   * estreitos; sem altura pro fader, pan, M e S vão pro lado dele.
   */
  place?: 'mesa' | 'bolso'
}

/** Largura mínima do canal: 14 canais inteiros em 1280 px (mockup v5). */
const STRIP_MIN_PX = 76
/** No EDITAR CANAIS o canal fica mais largo, pra lixeira armada ("Apagar?", 80 px medidos no Chrome) caber com 4 px de cada lado. */
const EDIT_STRIP_MIN_PX = 88
/** No palco de bolso, o menor canal com M e S de 32 px; com pan, M e S ao lado do fader, 104 px (124 com M e S lado a lado). */
const POCKET_STRIP_MIN_PX = 74
const BESIDE_STRIP_MIN_PX: Record<StripBeside, number> = { coluna: 104, linha: 124 }
/** Com eles ao lado não há altura pra empilhar alça, lápis e lixeira: lado a lado, com a lixeira armada (80 px). */
const BESIDE_EDIT_MIN_PX = 184
/** Altura do canal no palco de bolso abaixo da qual pan, M e S vão pro lado: embaixo, sobrariam menos de 120 px de fader. */
const BESIDE_BELOW_PX = 240
/** E abaixo desta (Android deitado, iPhone SE com zoom) M e S não cabem mais um em cima do outro com o nome embaixo. */
const BESIDE_ROW_BELOW_PX = 126
const besideFor = (height: number): StripBeside | false => (!(height > 0) || height >= BESIDE_BELOW_PX ? false : height < BESIDE_ROW_BELOW_PX ? 'linha' : 'coluna')
/** Folga de baixo da caixa do mixer (pb-2). Com a barra de rolagem de lado, a barra ocupa parte dela. */
const SCROLL_PAD_BOTTOM_PX = 8

// Classes literais por largura mínima (o Tailwind só gera o que aparece escrito).
const FILL_SLOT: Record<number, string> = {
  [POCKET_STRIP_MIN_PX]: 'min-w-[74px] flex-1 basis-0',
  [STRIP_MIN_PX]: 'min-w-[76px] flex-1 basis-0',
  [EDIT_STRIP_MIN_PX]: 'min-w-[88px] flex-1 basis-0',
  [BESIDE_STRIP_MIN_PX.coluna]: 'min-w-[104px] flex-1 basis-0',
  [BESIDE_STRIP_MIN_PX.linha]: 'min-w-[124px] flex-1 basis-0',
  [BESIDE_EDIT_MIN_PX]: 'min-w-[184px] flex-1 basis-0',
}
const SLOT =
  'h-full shrink-0 snap-start rounded-ps-md transition-opacity duration-150 not-first:shadow-[-1px_0_0_var(--color-ps-line)] data-[dragging=true]:opacity-40 data-[drop-target=true]:inset-ring-2 data-[drop-target=true]:inset-ring-ps-line-3'

interface Drag { from: number; over: number }

const NO_PAN_SPLIT = 'Com Click e Guia separados o pan não decide a saída'
const NO_PAN_AUTO = 'Com o pan automático ligado o lado vem do papel do canal (Click e Guia de um lado, o resto do outro). Desligue nas Configurações pra girar o knob.'

/**
 * Por que o knob não muda o som (o title dele), ou nulo quando muda. Em "Click e Guia separados" o
 * pan não decide a saída; em "4 ou mais saídas", só nos canais normais. Em "Tudo junto" com o pan
 * automático ligado o motor usa o lado do papel de cada canal (Aviso T29 :286).
 */
function panLock(mode: StageView['outputs']['mode'], ch: StageChannel, autoPan: boolean): string | null {
  if (mode === 'split2') return NO_PAN_SPLIT
  if (mode === 'multi') return ch.role === 'normal' ? null : NO_PAN_SPLIT
  return autoPan ? NO_PAN_AUTO : null
}

/**
 * Mixer novo do palco (v5 .mixwrap): canais e o PRINCIPAL ao lado. Os canais dividem a largura;
 * com mais canais do que cabem inteiros (76 px no mínimo), cada um fica com a largura de um
 * canal inteiro e a fileira rola de lado, encaixando em canais inteiros. No EDITAR CANAIS:
 * lápis, alça de arrastar (ponteiro, vale no toque; as setas também movem) e lixeira de 2 toques.
 * Com as faixas juntas por família (`view.family`, T4): a linha em cima dos canais (no EDITAR
 * CANAIS, a frase do grupo), sem alça em canal nenhum e o grupo sem lápis e sem lixeira.
 */
export function StageMixer({ view, actions, clock, place = 'mesa' }: StageMixerProps) {
  const { channels, channelEditMode, outputs, click, transition, master, autoPan = false, family, held } = view
  const scrollRef = useRef<HTMLDivElement>(null)
  const [innerWidth, setInnerWidth] = useState(0)
  // Altura da barra de rolagem de lado, medida: 5 px onde vale o ::-webkit-scrollbar do index.css
  // (Chrome, Edge, app, Safari de mesa); 0 com barra por cima do conteúdo (iPad).
  const [scrollbar, setScrollbar] = useState(0)
  const pocket = place === 'bolso'
  const [beside, setBeside] = useState<StripBeside | false>(false)
  const dragRef = useRef<Drag | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)

  // Trocar de música (outros canais) ou sair do EDITAR CANAIS desarma a lixeira.
  const resetKey = `${channelEditMode}|${channels.map((ch) => ch.id).join('|')}`
  const trash = useTwoTapConfirm((id) => actions.removeChannel(id), { resetKey })
  // Uma lixeira armada no palco inteiro (Ruling T16-lixeira): armar a do canal desarma a da seção e
  // a do REPERTÓRIOS, e armar uma delas desarma a do canal.
  const trashId = useId()
  useExclusiveArm(trash.armedId !== null, trashId, trash.disarm)

  useEffect(() => {
    const el = scrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      setInnerWidth(el.clientWidth)
      setScrollbar(Math.max(0, el.offsetHeight - el.clientHeight))
      setBeside(pocket && besideFor(el.clientHeight))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [pocket])

  const ownMin = beside ? BESIDE_STRIP_MIN_PX[beside] : pocket ? POCKET_STRIP_MIN_PX : STRIP_MIN_PX
  const minWidth = !channelEditMode ? ownMin : beside ? BESIDE_EDIT_MIN_PX : EDIT_STRIP_MIN_PX
  const fit = fitStrips(innerWidth, 0, minWidth)
  // Sem medida ainda (primeiro quadro) os canais dividem a largura com o mínimo; o navegador rola o que sobrar.
  const scrolls = innerWidth > 0 && channels.length > fit.count

  /** Canal debaixo do ponteiro (pela borda direita de cada um); depois do último, o último. */
  const slotAt = (clientX: number): number => {
    const slots = scrollRef.current?.querySelectorAll<HTMLElement>('[data-strip-slot]')
    if (!slots || slots.length === 0) return 0
    for (let i = 0; i < slots.length; i++) if (clientX < slots[i].getBoundingClientRect().right) return i
    return slots.length - 1
  }
  const endDrag = () => {
    dragRef.current = null
    setDrag(null)
  }
  const handleFor = (i: number): React.HTMLAttributes<HTMLElement> => ({
    onPointerDown: (e) => {
      if (e.button > 0) return
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId)
      } catch {
        // Sem captura o arrasto vale enquanto o ponteiro estiver em cima da alça.
      }
      dragRef.current = { from: i, over: i }
      setDrag(dragRef.current)
    },
    onPointerMove: (e) => {
      const d = dragRef.current
      if (!d || d.from !== i) return
      const over = slotAt(e.clientX)
      if (over === d.over) return
      dragRef.current = { from: i, over }
      setDrag(dragRef.current)
    },
    onPointerUp: () => {
      const d = dragRef.current
      endDrag()
      if (d && d.from === i && d.over !== d.from) actions.reorderChannel(d.from, d.over)
    },
    onPointerCancel: endDrag,
    onLostPointerCapture: endDrag,
    onKeyDown: (e) => {
      const to = e.key === 'ArrowLeft' ? i - 1 : e.key === 'ArrowRight' ? i + 1 : null
      if (to === null) return
      // As setas aqui movem o canal, não a música.
      e.preventDefault()
      e.stopPropagation()
      if (to >= 0 && to < channels.length) actions.reorderChannel(i, to)
    },
  })

  return (
    <section aria-label="Mixer" data-tour="mixer" className="flex h-full min-h-0 w-full gap-2.5 font-ps-sans">
      <div
        data-mixer-box=""
        // A barra de rolagem entra na folga de baixo: os faders dos canais continuam na linha do fader do PRINCIPAL.
        style={scrollbar > 0 ? { paddingBottom: Math.max(0, SCROLL_PAD_BOTTOM_PX - scrollbar) } : undefined}
        className={cx('flex min-h-0 min-w-0 flex-1 rounded-ps-2xl bg-ps-well px-1 inset-ring inset-ring-ps-line', beside ? 'pt-1.5 pb-1' : 'pt-2.5 pb-2', family && 'flex-col')}
      >
        {/* Faixas juntas por família (T4): a linha em cima dos canais; no EDITAR CANAIS, a frase do grupo. */}
        {family && (
          <p data-family-note="" role="status" className="shrink-0 px-2 pb-1.5 text-ps-sm leading-snug text-pretty text-ps-mut">
            {channelEditMode ? family.editNote : family.note}
          </p>
        )}
        {/* A folga dos lados fica na caixa, que não rola: a área que rola tem a largura exata dos canais
            inteiros, então encaixado em qualquer posição nenhum pedaço de canal vizinho aparece. */}
        <div ref={scrollRef} data-mixer-scroll="" className={cx('flex min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overflow-y-hidden', family && 'min-h-0')}>
          {channels.length === 0 && !held && <p className="m-auto px-4 text-center text-ps-sm text-ps-mut">Os canais da música aparecem aqui.</p>}
          {/* A música guardada sem abrir no aparelho com pouca memória (T5): o aviso no lugar dos canais. */}
          {channels.length === 0 && held && <HeldSongNotice text={held.text} onRetry={held.retry ? () => actions.retryHeldSong() : undefined} />}
          {channels.map((ch, i) => (
            <div
              key={ch.id}
              data-strip-slot={i}
              data-dragging={drag?.from === i}
              data-drop-target={drag !== null && drag.over === i && drag.over !== drag.from}
              className={cx(SLOT, !scrolls && FILL_SLOT[minWidth])}
              style={scrolls ? { width: fit.width } : undefined}
            >
              <ChannelStrip
                ch={ch}
                panLock={panLock(outputs.mode, ch, autoPan)}
                editMode={channelEditMode}
                beside={beside}
                clock={clock}
                count={ch.id === click.channelId ? transition : null}
                onVolume={(g) => actions.setVolume(ch.id, g)}
                onPan={(p) => actions.setPan(ch.id, p)}
                onMute={() => actions.toggleMute(ch.id)}
                onSolo={() => actions.toggleSolo(ch.id)}
                onEdit={() => actions.openChannelEdit(ch.id)}
                onRemove={() => trash.press(ch.id)}
                removeArmed={trash.armedId === ch.id}
                // Com as famílias juntas (T4) a ordem fica travada na música inteira: sem alça.
                dragHandle={channelEditMode && !family ? handleFor(i) : undefined}
              />
            </div>
          ))}
        </div>
      </div>
      {!pocket && (
        <MasterStrip
          master={master}
          channelEditMode={channelEditMode}
          clock={clock}
          onVolume={(g) => actions.setMasterVolume(g)}
          onToggleMute={() => actions.toggleMasterMute()}
          onToggleChannelEdit={() => actions.toggleChannelEditMode()}
          outputs={outputs}
        />
      )}
    </section>
  )
}
