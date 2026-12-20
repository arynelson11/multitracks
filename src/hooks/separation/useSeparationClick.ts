// O BPM, a grade da música e o click da separação aberta. A grade é medida na bateria (sem ela,
// instrumental ou baixo) no Worker: sozinha quando a faixa chega (planos com a detecção), perto do BPM
// que a pessoa escolheu, ou pelo botão. O click nasce alinhado nela e, depois de criado, é refeito
// sozinho quando o BPM, o compasso, o som ou o ajuste mudam.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BPM_COPY, CLICK_COPY } from '../../components/separation/toolsCopy'
import { separatorGridUsable } from '../../lib/autoClick'
import type { BeatGrid } from '../../lib/beatGrid'
import { changeClickSelection, getClickSampleUrl, loadClickSelection, saveClickSelection, type ClickLibrarySelection } from '../../lib/clickLibrary'
import type { Analyst } from '../../lib/separation/analysis'
import { readSepPrefs, writeSepPrefs, type SepPrefs } from '../../lib/separation/sepPrefs'
import {
  BEATS_PER_BAR, bpmReport, clickPlan, generateSeparatorClick, normalizeBpm, nudgeOffset, pickGridSource, scaleBpm, stepBpm, tapTempo, type SeparatorMeter,
} from '../../lib/separation/separatorClick'
import { beatSeconds, timelineGrid, type TimelineGrid } from '../../lib/separation/timeline'
import { CLICK_ID, trackLabel } from '../../lib/separation/tracks'
import { coming, engineReaches, sized, type SeparationTracks } from './useSeparationTracks'

/** Espera depois da última mudança: refazer o click e medir de novo. */
const REDO_DELAY_MS = 600
const MEASURE_DELAY_MS = 400
/** Parou de bater o tempo por mais que isto: começa outra contagem (o mesmo do Metrônomo do palco). */
const TAP_PAUSE_MS = 2500
/** Na separação, "120" quer dizer sem valor (P6): só conta como BPM se a pessoa escolheu. */
const NO_BPM = '120'

interface Measured { key: string; bpm: string; beats: number; grid: BeatGrid }

export interface SeparationClick {
  bpm: string
  /** Há um BPM de verdade (gravado, medido ou escolhido). */
  bpmKnown: boolean
  meter: SeparatorMeter; accent: boolean; shift: number; offsetMs: number; sel: ClickLibrarySelection
  /** A grade da régua; nula: a régua conta o tempo do relógio. */
  grid: TimelineGrid | null
  hasClick: boolean
  info: string; busy: 'click' | 'bpm' | null; message: string | null
  setBpm(text: string): void; step(d: 1 | -1): void; tap(): void; scale(f: 2 | 0.5): void
  setMeter(m: SeparatorMeter): void; setAccent(on: boolean): void; moveOne(d: 1 | -1): void; nudge(ms: 10 | -10): void
  setSel(p: Partial<ClickLibrarySelection>): void
  detect(): Promise<void>
  /** Cria (ou refaz) o canal de click; verdadeiro se deu certo. */
  generate(): Promise<boolean>
}

const numberOf = (text: string): number => { const n = parseFloat(text.replace(',', '.')); return Number.isFinite(n) && n >= 20 ? n : 120 }

/** Toca a amostra escolhida, pra ouvir o som antes de ter o click. */
async function previewClick(sel: ClickLibrarySelection): Promise<void> {
  let ctx: AudioContext | undefined
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    ctx = new Ctx()
    // No iPhone o áudio só acorda dentro do toque, antes de esperar a amostra.
    ctx.resume().catch(() => { /* segue dormindo: só não se ouve a prévia */ })
    const node = ctx.createBufferSource()
    node.buffer = await ctx.decodeAudioData(await (await fetch(getClickSampleUrl(sel.type, sel.subdivision))).arrayBuffer())
    node.connect(ctx.destination)
    node.start()
  } catch {
    // Só uma prévia: sem ela, nada muda.
  }
  // Também quando a amostra não chega: o navegador só deixa uns poucos áudios abertos.
  setTimeout(() => { void ctx?.close() }, 2000)
}

export function useSeparationClick(i: { sepId: string; initialBpm: string; tracks: SeparationTracks; analyst: Analyst; /** Mede sozinho quando a faixa chega. */ autoDetect: boolean }): SeparationClick {
  const { sepId, tracks, analyst, autoDetect } = i
  const { engine, audio, stems, putGenerated } = tracks
  const [prefs, setPrefs] = useState<SepPrefs>(() => readSepPrefs(sepId))
  const [bpm, setBpmText] = useState(i.initialBpm || NO_BPM)
  const [accent, setAccentOn] = useState(true)
  const [sel, setSelection] = useState(() => loadClickSelection())
  const [measured, setMeasured] = useState<Measured | null>(null)
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState<'click' | 'bpm' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const taps = useRef<number[]>([])
  /** Mudanças da pessoa que refazem o click. */
  const [edits, setEdits] = useState(0)

  const { meter, shift, offsetMs } = prefs
  const beats = BEATS_PER_BAR[meter]
  const hasClick = stems.some((s) => s.id === CLICK_ID)
  // Com o click já feito, o 120 é o BPM dele (as separações de antes desta tela não guardavam a escolha).
  const bpmKnown = bpm !== NO_BPM || prefs.bpmChosen || hasClick
  const from = useMemo(() => pickGridSource(stems), [stems])
  const fromId = from?.id ?? null
  const audioKey = from?.key ?? null
  const fromKey = fromId !== null && audio.status[fromId] === 'pronta' ? audioKey : null
  const current = measured && measured.key === fromKey && measured.beats === beats && measured.bpm === bpm ? measured : null
  const good = current && separatorGridUsable(current.grid) ? current.grid : null

  const patchPrefs = useCallback((p: Partial<SepPrefs>) => {
    setPrefs((old) => ({ ...old, ...p }))
    writeSepPrefs(sepId, p)
  }, [sepId])

  // A mesma medida pedida duas vezes (a régua e o click) é feita uma vez só.
  const cache = useRef<{ key: string; result: Promise<BeatGrid> } | null>(null)
  const measure = useCallback((near: number | undefined, perBar: number): Promise<BeatGrid> | null => {
    const buffer = fromId === null ? null : engine.bufferOf(fromId)
    if (!buffer) return null
    const key = `${audioKey}|${near ?? 'auto'}|${perBar}`
    if (cache.current?.key !== key) cache.current = { key, result: analyst.grid(buffer, { nearBpm: near, beatsPerBar: perBar }) }
    const { result } = cache.current
    result.catch(() => { if (cache.current?.result === result) cache.current = null })
    return result
  }, [engine, analyst, fromId, audioKey])

  // Sem medida pro que está na tela: mede perto do BPM que há, ou do zero no plano com a detecção.
  const wants = fromKey !== null && !current && (bpmKnown || autoDetect)
  const remeasuring = measured !== null
  useEffect(() => {
    if (!wants || fromKey === null) return
    let alive = true
    const t = window.setTimeout(() => {
      const near = bpmKnown ? numberOf(bpm) : undefined
      const done = (grid: BeatGrid) => {
        if (!alive) return
        const clear = near === undefined && separatorGridUsable(grid)
        const found = clear ? bpmReport(grid, '').bpm : bpm
        setMeasured({ key: fromKey, bpm: found, beats, grid })
        setBpmText(found)
        // Música de 120 de verdade: conta como BPM, também ao reabrir.
        if (clear && found === NO_BPM) patchPrefs({ bpmChosen: true })
      }
      measure(near, beats)?.then(done, (e: unknown) => {
        if (!alive) return
        console.error('[Separação] a medida do BPM falhou', e)
        done({ bpm: numberOf(bpm), firstBeat: 0, downbeat: 0, confidence: 0 })
      })
    }, remeasuring ? MEASURE_DELAY_MS : 0)
    return () => { alive = false; window.clearTimeout(t) }
  }, [wants, fromKey, bpm, bpmKnown, beats, measure, remeasuring, patchPrefs])

  const grid = useMemo<TimelineGrid | null>(() => {
    if (good) return timelineGrid({ bpm: good.bpm, beatsPerBar: beats, firstBeat: good.firstBeat, downbeat: good.downbeat, shift })
    if (!bpmKnown) return null
    // Medindo de novo: o "1" fica onde estava até a conta chegar. Sem pulso claro, conta do zero.
    const last = !current && measured && separatorGridUsable(measured.grid) ? measured.grid : null
    return timelineGrid({ bpm: numberOf(bpm), beatsPerBar: beats, firstBeat: last ? last.firstBeat + last.downbeat * beatSeconds(last) : 0, downbeat: 0, shift })
  }, [good, current, measured, bpmKnown, bpm, beats, shift])

  // ───────── Click ─────────

  const job = useRef(0)
  const generate = useCallback(async (): Promise<boolean> => {
    const mine = ++job.current
    setBusy('click')
    setMessage(null)
    try {
      // O click nasce alinhado na bateria: se ela ainda está descendo, espera. E sem BPM, a medida é a
      // mesma que o plano com a detecção já está fazendo, do zero.
      await engineReaches(engine, (s) => (fromId === null || !coming(s.status[fromId])) && sized(s))
      if (mine !== job.current) return false
      let g: BeatGrid | null = current?.grid ?? null
      try { g ??= (await measure(!bpmKnown && autoDetect ? undefined : numberOf(bpm), beats)) ?? null } catch (e) { if (mine === job.current) console.warn('[Click] a análise falhou, gerando no BPM digitado a partir de 0:00', e) }
      // Mudou (ou a tela fechou) enquanto media: este nem começa a ser feito.
      if (mine !== job.current) return false
      // Sem BPM e com o pulso pouco claro não há em que alinhar: sair em 120 seria um palpite.
      if (!bpmKnown && !separatorGridUsable(g)) {
        setMessage(CLICK_COPY.needBpm)
        return false
      }
      const plan = clickPlan({ typedBpm: bpm, offsetMs, downbeatShift: shift, grid: g })
      const url = await generateSeparatorClick({ plan, durationSec: engine.getSnapshot().duration || 600, sel, accentBeat1: accent, meter })
      const blob = await (await fetch(url)).blob()
      URL.revokeObjectURL(url)
      // Outra mudança no meio do caminho: só o click mais novo entra.
      if (mine !== job.current) return false
      putGenerated(CLICK_ID, blob, `click_${Date.now()}.wav`)
      return true
    } catch (e) {
      console.error('Erro ao gerar o click', e)
      if (mine === job.current) setMessage(BPM_COPY.clickError)
      return false
    } finally {
      if (mine === job.current) setBusy(null)
    }
  }, [engine, fromId, current, measure, bpm, bpmKnown, autoDetect, beats, offsetMs, shift, sel, accent, meter, putGenerated])
  const generateRef = useRef(generate)
  useLayoutEffect(() => { generateRef.current = generate })
  // O click que sai da tela no meio da geração não entra em lugar nenhum.
  useEffect(() => () => { job.current += 1 }, [])
  useEffect(() => {
    // Com o primeiro click ainda sendo feito também: senão ele nasceria com o ajuste de antes.
    if (edits === 0 || (!hasClick && busy !== 'click')) return
    const t = window.setTimeout(() => { void generateRef.current() }, REDO_DELAY_MS)
    return () => window.clearTimeout(t)
    // Só uma mudança da pessoa refaz; o click que acabou de entrar não.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edits])
  const touch = useCallback(() => setEdits((n) => n + 1), [])

  const setBpm = useCallback((text: string) => {
    setInfo('')
    setMessage(null)
    setBpmText(normalizeBpm(text.replace(',', '.')))
    patchPrefs({ bpmChosen: true })
    touch()
  }, [patchPrefs, touch])

  const detect = useCallback(async () => {
    const pending = measure(undefined, beats)
    if (!pending || !from || fromKey === null) {
      setInfo(from ? BPM_COPY.waitTrack(trackLabel(from)) : BPM_COPY.noTrack)
      return
    }
    setBusy('bpm')
    setInfo('')
    try {
      const g = await pending
      const report = bpmReport(g, trackLabel(from))
      setInfo(report.info)
      // Pulso pouco claro é só um palpite: a frase avisa, e o BPM, a régua e o click ficam como estavam.
      if (!separatorGridUsable(g)) return
      setMeasured({ key: fromKey, bpm: report.bpm, beats, grid: g })
      setBpmText(report.bpm)
      patchPrefs({ shift: 0, bpmChosen: true })
      touch()
    } catch (e) {
      console.error('[Click] a detecção do BPM falhou', e)
      setInfo(BPM_COPY.detectError)
    } finally {
      setBusy(null)
    }
  }, [measure, beats, from, fromKey, patchPrefs, touch])

  return {
    bpm, bpmKnown, meter, accent, shift, offsetMs, sel, grid, hasClick, info, busy, message, setBpm, detect, generate,
    step: (d) => setBpm(stepBpm(bpm, d)),
    scale: (f) => setBpm(scaleBpm(bpm, f)),
    tap: () => {
      const now = Date.now()
      if (now - (taps.current.at(-1) ?? now) > TAP_PAUSE_MS) taps.current = []
      const t = tapTempo(taps.current, now)
      taps.current = t.taps
      if (t.bpm) setBpm(t.bpm)
    },
    setMeter: (m) => { patchPrefs({ meter: m, shift: 0 }); touch() },
    setAccent: (on) => { setAccentOn(on); touch() },
    moveOne: (d) => { patchPrefs({ shift: wrapShift(shift + d, beats) }); touch() },
    nudge: (ms) => { patchPrefs({ offsetMs: nudgeOffset(offsetMs, ms) }); touch() },
    setSel: (p) => {
      // Som sem a subdivisão marcada (o Saw no 1/16): a subdivisão vai pra disponível mais próxima.
      const next = changeClickSelection(sel, p)
      setSelection(next)
      saveClickSelection(next)
      touch()
      if (!hasClick || !audio.playing) void previewClick(next)
    },
  }
}

/** O "1" andando no compasso: de -metade a +metade, dando a volta. */
function wrapShift(shift: number, beats: number): number {
  const s = ((shift % beats) + beats) % beats
  return s > beats / 2 ? s - beats : s
}
