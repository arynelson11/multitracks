// A linha do tempo da tela da Separação (plano de 2026-12-20): as contas da régua, da agulha, do zoom,
// do ciclo e das seções. Tudo puro, sem React e sem DOM: a tela só desenha o que sai daqui.
//
// Dois jeitos de contar: com a grade da música (BPM, compasso e o primeiro "1"), em compasso e tempo;
// sem ela (`null`), no tempo do relógio, e aí nada gruda em lugar nenhum.

/** A grade da música. `firstBar`: segundos do primeiro "1" cheio, sempre dentro do primeiro compasso. */
export interface TimelineGrid { bpm: number; beatsPerBar: number; firstBar: number }

/** Zoom todo: 170 px por segundo. */
export const MAX_PX_PER_SECOND = 170
/** Folga depois do fim da música. */
const TAIL_PX = 18
/** Entrada menor que um quarto de tempo é silêncio da gravação, não um compasso. */
const PICKUP_BEATS = 0.25
/** Folga do relógio (a conta em ponto flutuante cai um nada antes da linha), em tempos. */
const BEAT_EPS = 1e-4
/** Sem grade: tamanho mínimo de um trecho e o passo das setas, em segundos. */
const FREE_MIN_SPAN = 0.5
const FREE_STEP = 5
/** Altura das faixas: teto no automático e na mão. */
const AUTO_LANE_MAX = 150
const LANE_MAX = 230
/** A agulha passou daqui (parte da largura): a tela vira, e ela volta aqui. */
const FOLLOW_AT = 0.92
const FOLLOW_TO = 0.06
/** Espaço mínimo entre números da régua, em px, e a partir de quanto o relógio cabe ao lado deles. */
const RULER_MIN_GAP = 38
const RULER_CLOCK_GAP = 92
const RULER_TICK_GAP = 7
const RULER_TIME_GAP = 56
const TIME_STEPS: readonly number[] = [1, 2, 5, 10, 20, 30, 60, 120, 300, 600]
/** Mais marcas que isso é grade quebrada. */
const MAX_MARKS = 5000

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const mod = (a: number, m: number): number => ((a % m) + m) % m

export function beatSeconds(g: Pick<TimelineGrid, 'bpm'>): number { return 60 / g.bpm }
export function barSeconds(g: Pick<TimelineGrid, 'bpm' | 'beatsPerBar'>): number { return beatSeconds(g) * g.beatsPerBar }

/** A grade pela medida da música (primeiro tempo e qual deles é o "1") e pelo "Mover o 1" (`shift`, em tempos). */
export function timelineGrid(i: { bpm: number; beatsPerBar: number; firstBeat: number; downbeat: number; shift: number }): TimelineGrid {
  const bar = barSeconds(i)
  const first = mod(i.firstBeat + (i.downbeat + i.shift) * beatSeconds(i), bar)
  return { bpm: i.bpm, beatsPerBar: i.beatsPerBar, firstBar: bar - first < 1e-6 ? 0 : first }
}

/** O número do compasso que começa no primeiro "1" cheio: 2 quando há entrada antes dele, senão 1. */
const firstBarNumber = (g: TimelineGrid): number => (g.firstBar > PICKUP_BEATS * beatSeconds(g) ? 2 : 1)

/** Posição em compasso e tempo. O que vem antes do primeiro "1" cheio (a entrada) é o compasso 1. */
export function barBeatAt(t: number, g: TimelineGrid): { bar: number; beat: number } {
  const b = Math.floor((t - g.firstBar) / beatSeconds(g) + BEAT_EPS)
  const bar = Math.floor(b / g.beatsPerBar) + firstBarNumber(g)
  return bar < 1 ? { bar: 1, beat: 1 } : { bar, beat: mod(b, g.beatsPerBar) + 1 }
}

/** Segundos do começo do compasso `bar`, nunca antes do começo da música. */
export function barStart(bar: number, g: TimelineGrid): number {
  return Math.max(0, g.firstBar + (bar - firstBarNumber(g)) * barSeconds(g))
}

/** A POSIÇÃO do visor: "10.3", ou um traço sem a grade. */
export function positionText(t: number, g: TimelineGrid | null): string {
  if (!g) return '–'
  const p = barBeatAt(t, g)
  return `${p.bar}.${p.beat}`
}

/** Cola no tempo mais perto (sem grade, só segura dentro da música). */
export function snapToBeat(t: number, g: TimelineGrid | null, duration: number): number {
  if (!g) return clamp(t, 0, duration)
  const beat = beatSeconds(g)
  return clamp(g.firstBar + Math.round((t - g.firstBar) / beat) * beat, 0, duration)
}

/**
 * Cola no "1" mais perto, sempre antes do fim. É pra seção que a análise achou: ela mede de 2 em 2
 * segundos, e uma seção que começa no meio do compasso faria o pulo do palco sair do tempo. O zero da
 * música não mexe, e sem grade nada gruda.
 */
export function snapToBar(t: number, g: TimelineGrid | null, duration: number): number {
  if (!g || t <= 0) return clamp(t, 0, duration)
  const bar = barSeconds(g)
  const last = Math.ceil((duration - g.firstBar) / bar) - 1
  return Math.max(0, g.firstBar + Math.min(last, Math.round((t - g.firstBar) / bar)) * bar)
}

/** Setas: o próximo "1", ou o começo deste compasso (do anterior, em cima da linha). Sem grade, 5 segundos. */
export function stepBar(t: number, dir: 1 | -1, g: TimelineGrid | null, duration: number): number {
  if (!g) return clamp(t + dir * FREE_STEP, 0, duration)
  const to = dir > 0 ? barStart(barBeatAt(t + 0.02, g).bar + 1, g) : barStart(barBeatAt(Math.max(0, t - 0.25), g).bar, g)
  return clamp(to, 0, duration)
}

// ───────── Zoom ─────────

const fitPxPerSecond = (width: number, duration: number): number => Math.max(0.01, (Math.max(60, width) - TAIL_PX) / Math.max(1, duration))

/** Pixels por segundo do zoom de 0 (a música inteira na tela) a 1 (o teto). Cada passo multiplica por igual. */
export function pxPerSecond(zoom: number, width: number, duration: number): number {
  const min = fitPxPerSecond(width, duration)
  return min * (Math.max(min, MAX_PX_PER_SECOND) / min) ** clamp(zoom, 0, 1)
}

/** A volta do `pxPerSecond` (a pinça e o "caber" usam). */
export function zoomOfPxPerSecond(pps: number, width: number, duration: number): number {
  const min = fitPxPerSecond(width, duration)
  const range = Math.log(Math.max(min, MAX_PX_PER_SECOND) / min)
  return range > 0 ? clamp(Math.log(pps / min) / range, 0, 1) : 0
}

/** Largura da linha do tempo: a música inteira com uma folga, e nunca menos que a tela. */
export function timelineWidth(width: number, duration: number, pps: number): number {
  return Math.max(width, duration * pps + TAIL_PX)
}

/** Rolagem que deixa o tempo `t` no pixel `x` da tela depois do zoom. */
export function scrollForAnchor(t: number, x: number, pps: number, width: number): number {
  return Math.max(0, t * pps - clamp(x, 0, width))
}

/** Altura de cada faixa no automático: dividem a altura que há, com piso e teto. */
export function autoLaneHeight(available: number, count: number, floor: number): number {
  return clamp(Math.floor(available / Math.max(1, count)), floor, AUTO_LANE_MAX)
}
/** Altura escolhida na lente (0 a 1) e a volta dela. */
export function laneHeightFromZoom(k: number, floor: number): number { return Math.round(floor + (LANE_MAX - floor) * clamp(k, 0, 1)) }
export function laneZoomOf(height: number, floor: number): number { return clamp((height - floor) / (LANE_MAX - floor), 0, 1) }

/** A tela acompanha a agulha virando página: devolve a rolagem nova, ou nulo se ela ainda está à vista. */
export function followScroll(needleX: number, scrollLeft: number, width: number): number | null {
  const x = needleX - scrollLeft
  return x > width * FOLLOW_AT || x < 0 ? Math.max(0, needleX - width * FOLLOW_TO) : null
}

// ───────── Régua ─────────

/** `x` em px a partir do começo da música. `forte` leva o número; `fraco` é o compasso sem número; `tempo`, o risco pequeno. */
export interface RulerMark { x: number; kind: 'forte' | 'fraco' | 'tempo'; label?: string; clock?: string }

/** As marcas da régua que caem entre `from` e `to` (px), no zoom de agora. */
export function rulerMarks(i: { grid: TimelineGrid | null; pps: number; from: number; to: number; duration: number }): RulerMark[] {
  const { grid, pps, duration } = i
  const to = Math.min(i.to, duration * pps)
  if (!(pps > 0) || !Number.isFinite(to)) return []
  return grid ? barMarks(grid, pps, i.from, to) : timeMarks(pps, i.from, to)
}

function barMarks(g: TimelineGrid, pps: number, from: number, to: number): RulerMark[] {
  const beatPx = beatSeconds(g) * pps
  const barPx = beatPx * g.beatsPerBar
  if (!(barPx > 0)) return []
  let step = 1
  while (barPx * step < RULER_MIN_GAP) step *= 2
  const zero = g.firstBar * pps
  const first = firstBarNumber(g)
  const out: RulerMark[] = []
  for (let n = Math.ceil((from - zero) / barPx) - 1; out.length < MAX_MARKS; n++) {
    const x = zero + n * barPx
    if (x > to) break
    if (beatPx >= RULER_TICK_GAP) {
      for (let k = 1; k < g.beatsPerBar; k++) if (x + k * beatPx >= 0 && x + k * beatPx <= to) out.push({ x: x + k * beatPx, kind: 'tempo' })
    }
    const bar = n + first
    if (x < 0 || bar < 1) continue
    const labelled = mod(bar - 1, step) === 0
    if (!labelled) { out.push({ x, kind: 'fraco' }); continue }
    out.push({ x, kind: 'forte', label: String(bar), ...(barPx * step > RULER_CLOCK_GAP ? { clock: clockText(x / pps, false) } : {}) })
  }
  return out
}

function timeMarks(pps: number, from: number, to: number): RulerMark[] {
  const step = TIME_STEPS.find((s) => s * pps >= RULER_TIME_GAP) ?? TIME_STEPS[TIME_STEPS.length - 1]
  const tick = step / 5
  const ticks = tick * pps >= RULER_TICK_GAP
  const out: RulerMark[] = []
  for (let n = Math.max(0, Math.ceil(from / (step * pps)) - 1); out.length < MAX_MARKS; n++) {
    const x = n * step * pps
    if (x > to) break
    out.push({ x, kind: 'forte', label: clockText(n * step, false) })
    if (ticks) for (let k = 1; k < 5; k++) if (x + k * tick * pps <= to) out.push({ x: x + k * tick * pps, kind: 'tempo' })
  }
  return out
}

// ───────── Ciclo (o trecho que o LOOP repete) ─────────

export interface Cycle { start: number; end: number }

const minSpan = (g: TimelineGrid | null): number => (g ? beatSeconds(g) : FREE_MIN_SPAN)

/** Desenhar um trecho novo na régua, pra qualquer lado. */
export function cycleFromDrag(a: number, b: number, g: TimelineGrid | null, duration: number): Cycle {
  const [x, z] = [snapToBeat(a, g, duration), snapToBeat(b, g, duration)]
  const start = Math.min(x, z, Math.max(0, duration - minSpan(g)))
  return { start, end: Math.min(duration, Math.max(x, z, start + minSpan(g))) }
}

/** Puxar uma das pontas: ela gruda no tempo e nunca passa da outra. */
export function resizeCycle(c: Cycle, edge: 'start' | 'end', t: number, g: TimelineGrid | null, duration: number): Cycle {
  const at = snapToBeat(t, g, duration)
  return edge === 'start' ? { ...c, start: clamp(at, 0, c.end - minSpan(g)) } : { ...c, end: clamp(at, c.start + minSpan(g), duration) }
}

/** Levar o trecho inteiro pra outro lugar, do mesmo tamanho. */
export function moveCycle(c: Cycle, delta: number, g: TimelineGrid | null, duration: number): Cycle {
  const size = c.end - c.start
  const start = clamp(snapToBeat(c.start + delta, g, duration), 0, duration - size)
  return { start, end: start + size }
}

// ───────── Seções (as marcações da voz guia que dão nome a uma parte) ─────────

export interface SectionCue { id: string; time: number; label: string; file: string }
export interface SectionSpan { id: string; label: string; start: number; end: number }

/** Marcação que é nome de parte: a contagem ("1" a "6") e as dinâmicas não viram seção. */
export function isSectionCue(c: Pick<SectionCue, 'label' | 'file'>): boolean {
  return c.file.startsWith('Song Sections/') && !/^\d+$/.test(c.label)
}

/** Os trechos da linha SEÇÕES: cada parte vai até o começo da próxima, e a última até o fim. */
export function sectionSpans(cues: readonly SectionCue[], duration: number): SectionSpan[] {
  const s = cues.filter((c) => isSectionCue(c) && c.time < duration).sort((a, b) => a.time - b.time)
  return s.map((c, i) => ({ id: c.id, label: c.label, start: c.time, end: i + 1 < s.length ? s[i + 1].time : duration }))
}

/** A seção que está tocando em `t` (nula antes da primeira). */
export function sectionAt(spans: readonly SectionSpan[], t: number): SectionSpan | null {
  return spans.find((s) => t >= s.start - 0.001 && t < s.end) ?? null
}

/** O começo novo de uma seção arrastada: gruda no tempo e fica entre as vizinhas. Nulo se ela não existe. */
export function moveSectionStart(spans: readonly SectionSpan[], id: string, t: number, g: TimelineGrid | null, duration: number): number | null {
  const i = spans.findIndex((s) => s.id === id)
  if (i < 0) return null
  const lo = i > 0 ? spans[i - 1].start + minSpan(g) : 0
  return Math.max(lo, Math.min(spans[i].end - minSpan(g), snapToBeat(t, g, duration)))
}

/** O tempo novo de uma dinâmica arrastada: gruda no tempo e passa das outras, sem chegar no fim da música. */
export function moveCue(t: number, g: TimelineGrid | null, duration: number): number {
  return Math.min(Math.max(0, duration - minSpan(g)), snapToBeat(t, g, duration))
}

// ───────── Relógio ─────────

/** "0:04,8": minutos, segundos e o décimo com vírgula. Trunca: o tempo mostrado nunca está na frente. */
export function clockText(t: number, tenths = true): string {
  const d = Math.floor((Number.isFinite(t) ? Math.max(0, t) : 0) * 10 + 1e-6)
  const s = Math.floor(d / 10)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${tenths ? `,${d % 10}` : ''}`
}
