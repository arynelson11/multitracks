// O transporte da mesa: tocar, ir pro começo e pro fim, andar de compasso, o ciclo do LOOP e o CLICK.
import { useEffect, useState } from 'react'
import { useStable } from './useStable'
import type { SeparationSession } from '../../../hooks/useSeparationSession'
import { silenced } from '../../../lib/separation/mixEngine'
import { barBeatAt, barSeconds, barStart, sectionAt, snapToBeat, stepBar, type Cycle, type SectionSpan, type TimelineGrid } from '../../../lib/separation/timeline'
import { CLICK_ID } from '../../../lib/separation/tracks'
import type { DeskView } from './useDeskView'

export interface DeskTransport {
  playing: boolean
  cycle: Cycle | null
  loopOn: boolean
  /** O click existe e está sendo ouvido. */
  clickOn: boolean
  toggle(): void
  toStart(): void
  toEnd(): void
  step(dir: 1 | -1): void
  seek(t: number): void
  toggleLoop(): void
  setCycle(cycle: Cycle, on: boolean): void
  goSection(span: SectionSpan): void
  toggleClick(): void
}

/** Sem seções: quantos compassos repete o primeiro LOOP; sem grade, quantos segundos. */
const LOOP_BARS = 4
const LOOP_SECONDS = 10

/** O trecho do primeiro LOOP: a seção que está tocando; sem ela, 4 compassos a partir deste. */
function firstCycle(t: number, spans: readonly SectionSpan[], grid: TimelineGrid | null, duration: number): Cycle | null {
  if (!(duration > 0)) return null
  const now = sectionAt(spans, t)
  if (now) return { start: now.start, end: now.end }
  const size = Math.min(duration, grid ? LOOP_BARS * barSeconds(grid) : LOOP_SECONDS)
  const from = grid ? barStart(barBeatAt(t, grid).bar, grid) : t
  const start = snapToBeat(Math.max(0, Math.min(from, duration - size)), grid, duration)
  return { start, end: Math.min(duration, start + size) }
}

export function useDeskTransport(i: {
  session: SeparationSession
  view: DeskView
  spans: readonly SectionSpan[]
  /** O click acabou de nascer. */
  onClickMade(): void
  /** O plano tem a detecção: sem BPM ainda, criar o click espera a medida. */
  canMeasure: boolean
  /** Sem BPM não há como criar o click. */
  onNeedBpm(): void
}): DeskTransport {
  const { session, view, spans } = i
  const { engine, audio, mix, stems, setMix } = session.tracks
  const { click } = session
  const { grid } = click
  const [cycle, setCycleState] = useState<Cycle | null>(null)
  const [loopOn, setLoopOn] = useState(false)
  useEffect(() => { engine.setCycle(loopOn ? cycle : null) }, [engine, cycle, loopOn])

  const hasClick = stems.some((s) => s.id === CLICK_ID)
  const clickOn = hasClick && !silenced(CLICK_ID, mix)
  const jump = (t: number) => { engine.seek(t); view.reveal(t) }

  return {
    playing: audio.playing, cycle, loopOn, clickOn,
    toggle: useStable(() => { if (audio.playing || audio.waiting) engine.pause(); else void engine.play() }),
    toStart: useStable(() => jump(loopOn && cycle ? cycle.start : 0)),
    // Para no final: tocando até lá, a música terminaria na hora e voltaria pro começo. O próximo Play recomeça.
    toEnd: useStable(() => { engine.pause(); jump(audio.duration) }),
    step: useStable((dir: 1 | -1) => jump(stepBar(engine.now(), dir, grid, audio.duration))),
    seek: useStable((t: number) => engine.seek(t)),
    toggleLoop: useStable(() => {
      const c = cycle ?? firstCycle(engine.now(), spans, grid, audio.duration)
      if (!c) return
      setCycleState(c)
      setLoopOn(!loopOn)
    }),
    setCycle: useStable((c: Cycle, on: boolean) => { setCycleState(c); setLoopOn(on) }),
    goSection: useStable((s: SectionSpan) => {
      if (loopOn) setCycleState({ start: s.start, end: s.end })
      jump(s.start)
    }),
    toggleClick: useStable(() => {
      if (hasClick) {
        // Com outra faixa em solo, ligar o click põe ele junto: senão o botão acenderia sem som.
        const soloElsewhere = Object.entries(mix).some(([id, m]) => id !== CLICK_ID && m.soloed)
        setMix(CLICK_ID, clickOn ? { muted: true, soloed: false } : { muted: false, soloed: soloElsewhere })
        return
      }
      if (click.busy === 'click') return
      const { bpmKnown } = click
      if (!bpmKnown && !i.canMeasure) { i.onNeedBpm(); return }
      void click.generate().then((ok) => { if (ok) i.onClickMade(); else if (!bpmKnown) i.onNeedBpm() })
    }),
  }
}
