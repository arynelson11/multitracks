import { memo, useMemo, useRef } from 'react'
import type { CSSProperties, RefObject } from 'react'
import type { SeparationSession } from '../../../hooks/useSeparationSession'
import { silenced, type MixState } from '../../../lib/separation/mixEngine'
import { isSectionCue, type SectionSpan } from '../../../lib/separation/timeline'
import { GUIDE_ID, isGenerated, trackColor, trackKind, trackLabel } from '../../../lib/separation/tracks'
import { Icon } from '../../stage/icons'
import { cx } from '../../ui'
import { usePainter, type DeskFrame } from './deskFrame'
import { DynamicsRow } from './DynamicsRow'
import { Ruler } from './Ruler'
import { SectionRow } from './SectionRow'
import { DESK_COPY } from './studioCopy'
import { TrackHeader, type TrackHeaderProps } from './TrackHeader'
import { TrackLane, type TrackLaneProps } from './TrackLane'
import type { DeskTransport } from './useDeskTransport'
import type { DeskView } from './useDeskView'
import { useStable } from './useStable'

export interface TrackAreaProps {
  session: SeparationSession
  view: DeskView
  scroller: RefObject<HTMLDivElement | null>
  corner: RefObject<HTMLDivElement | null>
  transport: DeskTransport
  spans: readonly SectionSpan[]
  selected: string
  frame: DeskFrame
  fonts: boolean
  downloadLocked: boolean
  onSelect(id: string): void
  onDownload(id: string): void
  onAddSection(): void
}

/** Faixa mais baixa que isso fica em duas linhas justas. */
const LOW_LANE = 78
const DEFAULT_MIX: MixState = { volume: 1, pan: 0, muted: false, soloed: false }
const GENERATED_IN = 'transition-opacity duration-300 starting:opacity-0 motion-reduce:transition-none'

type TrackRowProps = TrackHeaderProps & TrackLaneProps & { fresh: boolean }

/** Uma faixa: o cabeçalho preso à esquerda e a pista. Memorizada: mexer numa não redesenha as outras. */
const TrackRow = memo(function TrackRow({ fresh, ...p }: TrackRowProps) {
  return (
    <div
      role="group" aria-label={p.label} data-studio-track={p.id} data-silenced={p.silenced}
      style={{ height: p.height, '--c': p.silenced ? 'var(--color-ps-dim)' : p.color } as CSSProperties} className={cx('relative flex', fresh && GENERATED_IN)}
    >
      <TrackHeader {...p} />
      <TrackLane {...p} />
    </div>
  )
})

/** A agulha nas faixas e a cabeça dela na régua: andam pelo quadro, sem renderizar nada. */
function Needle({ frame, pps, head }: { frame: DeskFrame; pps: number; head?: boolean }) {
  const el = useRef<HTMLDivElement>(null)
  usePainter(frame, ({ t }) => {
    const move = `translateX(${(t * pps).toFixed(2)}px)`
    if (el.current && el.current.style.transform !== move) el.current.style.transform = move
  })
  const line = 'pointer-events-none absolute bottom-0 z-[2] w-0 will-change-transform before:absolute before:inset-y-0 before:-left-[0.75px] before:w-[1.5px] before:bg-ps-arm before:shadow-[0_0_0_0.5px_color-mix(in_srgb,var(--color-ps-ink-0)_55%,transparent)] before:content-[""]'
  return head
    ? <div ref={el} aria-hidden="true" data-studio-needle="head" className={cx(line, 'top-0 left-0 before:top-[26px] after:absolute after:top-[13px] after:-left-[7px] after:h-[15px] after:w-3.5 after:rounded-[2px] after:bg-ps-arm after:[clip-path:polygon(0_0,100%_0,100%_55%,50%_100%,0_55%)] after:content-[""]')} />
    : <div ref={el} aria-hidden="true" data-studio-needle="line" className={cx(line, 'top-[calc(var(--ruler)+var(--sections)+var(--dyn))] left-(--head)')} />
}

function ClearButton({ letter, label, on, onPress }: { letter: string; label: string; on: string | null; onPress(): void }) {
  return (
    <button type="button" data-touch-exception="ms" aria-label={label} title={label} aria-pressed={on !== null} onClick={onPress} className="group/clear grid h-[30px] w-8 place-items-center text-[11.5px] font-extrabold select-none focus-visible:outline-2 focus-visible:outline-ps-or">
      <span className={cx('grid h-[22px] w-full place-items-center rounded-ps-sm', on ?? 'text-ps-dim group-hover/clear:text-ps-bone')}>{letter}</span>
    </button>
  )
}

/**
 * A área das faixas: um contêiner de rolagem só. Os cabeçalhos ficam presos à esquerda e a régua com as
 * seções, em cima, por `sticky`; a linha do tempo rola embaixo deles.
 */
export function TrackArea({ session, view, scroller, corner, transport, spans, selected, frame, fonts, downloadLocked, onSelect, onDownload, onAddSection }: TrackAreaProps) {
  const { tracks, click, guide, files } = session
  const { engine, audio, stems, mix, peaks } = tracks
  const { duration, status } = audio
  const { pps, width, lane } = view
  const low = lane < LOW_LANE

  const readLevel = useStable((id: string) => engine.level(id))
  const onPick = useStable((id: string, t: number) => { onSelect(id); transport.seek(t) })
  const onRetry = useStable((id: string) => engine.retry(id))
  // Sem nenhuma dinâmica (nem contagem), a linha delas não existe e o lugar fica pras faixas.
  const dynamics = useMemo(() => guide.cues.filter((c) => !isSectionCue(c) && c.time < duration), [guide.cues, duration])

  // O andamento geral conta as faixas resolvidas e a que está no ar: a diferença é o andamento dela.
  const settled = stems.filter((s) => status[s.id] === 'pronta' || status[s.id] === 'falhou').length
  const part = Math.min(1, Math.max(0, audio.progress * stems.length - settled))

  return (
    <div
      ref={scroller} role="region" aria-label={DESK_COPY.tracks} tabIndex={-1} data-studio-scroll="" data-scroll-reach="" onScroll={view.onScroll}
      style={dynamics.length === 0 ? { '--dyn': '0px' } as CSSProperties : undefined}
      className="min-w-0 flex-1 touch-pan-x touch-pan-y overflow-auto overscroll-contain bg-ps-ink-0 [scrollbar-color:var(--color-ps-s3)_transparent] [scrollbar-width:thin] focus:outline-none"
    >
      <div className="relative min-h-full" style={{ width: `calc(var(--head) + ${view.sheet}px)` }}>
        <div className="sticky top-0 z-[5] flex">
          <div ref={corner} data-corner="" className="sticky left-0 z-[3] w-(--head) shrink-0 bg-ps-s1 shadow-[inset_-1px_0_var(--color-ps-ink-0)]">
            <div className="relative z-[1] flex h-(--ruler) items-center justify-between border-b border-ps-ink-0 pr-3 pl-4 compact:pr-1.5 compact:pl-3">
              <span data-track-count="" className="ps-label compact:tracking-[0.02em]">{DESK_COPY.count(stems.length)}</span>
              <span className="flex gap-1 compact:gap-0">
                <ClearButton letter="M" label={DESK_COPY.clearMute} on={stems.some((s) => mix[s.id]?.muted) ? 'bg-ps-mute text-ps-ink' : null} onPress={() => tracks.clearMix('muted')} />
                <ClearButton letter="S" label={DESK_COPY.clearSolo} on={stems.some((s) => mix[s.id]?.soloed) ? 'bg-ps-solo text-ps-ink' : null} onPress={() => tracks.clearMix('soloed')} />
              </span>
            </div>
            <div className="relative flex h-(--sections) items-center justify-between border-b border-ps-ink-0 pl-4 compact:pl-3">
              <span className="ps-label compact:tracking-[0.06em]">{DESK_COPY.sections}</span>
              <button type="button" aria-label={DESK_COPY.addSection} title={DESK_COPY.addSection} onClick={onAddSection} className="group/add absolute right-1.5 bottom-0 grid size-ps-touch place-items-center text-ps-mut focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ps-or compact:right-0">
                <span className="absolute bottom-[3px] grid h-[26px] w-8 place-items-center rounded-[7px] group-hover/add:bg-ps-s3 group-hover/add:text-ps-bone short:bottom-0"><Icon name="plus" className="size-[15px]" /></span>
              </button>
            </div>
            {dynamics.length > 0 && (
              <div className="flex h-(--dyn) items-center border-b border-ps-ink-0 pl-4 compact:pl-3">
                <span className="ps-label compact:tracking-[0.06em]">{DESK_COPY.dynamics}</span>
              </div>
            )}
          </div>
          <div className="relative flex-1">
            <Ruler
              grid={click.grid} duration={duration} pps={pps} width={width} cycle={transport.cycle} loopOn={transport.loopOn} playing={transport.playing} frame={frame} fonts={fonts}
              timeAt={view.timeAt} onCycle={transport.setCycle} onToggleLoop={transport.toggleLoop} onSeek={transport.seek} onHold={view.hold}
            />
            <SectionRow spans={spans} grid={click.grid} duration={duration} pps={pps} frame={frame} fonts={fonts} timeAt={view.timeAt} onGo={transport.goSection} onMove={guide.move} onHold={view.hold} />
            {dynamics.length > 0 && <DynamicsRow cues={dynamics} grid={click.grid} duration={duration} pps={pps} fonts={fonts} timeAt={view.timeAt} onGo={transport.seek} onMove={guide.move} onHold={view.hold} />}
            <Needle head frame={frame} pps={pps} />
          </div>
        </div>
        {stems.map((s) => {
          const state = status[s.id] ?? 'esperando'
          return (
            <TrackRow
              key={s.id} id={s.id} label={trackLabel(s)} kind={trackKind(s)} color={trackColor(s)} mix={mix[s.id] ?? DEFAULT_MIX} fresh={isGenerated(s)}
              selected={s.id === selected} silenced={silenced(s.id, mix)} low={low} status={state} progress={state === 'carregando' ? part : 0} peaks={peaks[s.id] ?? null}
              downloadLocked={downloadLocked} downloading={files.downloadingId === s.id} frame={frame} readLevel={readLevel} onSelect={onSelect} onMix={tracks.setMix} onDownload={onDownload}
              pps={pps} width={width} height={lane} duration={duration} grid={click.grid} cues={s.id === GUIDE_ID ? guide.cues : null} fonts={fonts} timeAt={view.timeAt} onPick={onPick} onRetry={onRetry}
            />
          )
        })}
        <Needle frame={frame} pps={pps} />
      </div>
    </div>
  )
}
