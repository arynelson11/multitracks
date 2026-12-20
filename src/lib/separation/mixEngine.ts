// O motor da tela da Separação (plano de 2026-12-20). Um AudioContext só; cada faixa é um AudioBuffer ligado em ganho, pan e medidor.
//
// Sincronia: todas as faixas são agendadas no mesmo tick, com o mesmo instante (`when`, numa amostra
// cheia do contexto) e o mesmo ponto da música. O ciclo é o `loopStart`/`loopEnd` do próprio nó, igual em
// todas, então a volta não tem folga nem diferença entre elas. O que muda tocando nunca para a música:
// o mixer só mexe em parâmetro, e trocar o ciclo ou uma faixa agenda a nova pra amostra em que a antiga sai.
import type { MemoryClass } from '../memoryBudget'
import { TrackLoader, type LoaderTrack, type TrackStatus } from './trackLoader'

export type EngineTrack = LoaderTrack
/** O mixer de uma faixa: o ganho linear e o pan, como o palco lê. */
export interface MixState { volume: number; pan: number; muted: boolean; soloed: boolean }
export interface EngineCycle { start: number; end: number }
/** De onde a música saiu: em `when` (relógio do áudio) ela estava em `position`. */
export interface Anchor { when: number; position: number; cycle: EngineCycle | null }

/** O retrato do motor pra tela. Trocado por um novo a cada mudança (useSyncExternalStore). */
export interface EngineSnapshot {
  playing: boolean
  /** Tocar foi pedido e nenhuma faixa chegou ainda: começa sozinha. */
  waiting: boolean
  duration: number
  status: Readonly<Record<string, TrackStatus>>
  /** Quanto do áudio já chegou, de 0 a 1. */
  progress: number
}

export interface MixEngineOptions {
  createContext?(): AudioContext
  fetchImpl?: typeof fetch
  /** Classe do teto de memória do aparelho (memoryClassNow); nulo no computador. */
  memory: MemoryClass | null
  /** A música chegou no fim (sem ciclo). */
  onEnded?(): void
}

/** Folga pra agendar todas as faixas antes do instante de começar. */
const LEAD = 0.05
/** Constante de tempo do volume e do pan: muda sem estalo. */
const SMOOTH = 0.012
/** Subida e descida na pausa e na busca, pra o corte não estalar. */
const FADE = 0.008
/** Faixas que terminam com até esta diferença contam como do mesmo tamanho. */
const SAME_END = 0.25
/** Perto do fim, tocar recomeça do zero. */
const END_GAP = 0.05
const METER_FLOOR_DB = 48

export function positionOf(a: Anchor, t: number): number {
  const p = a.position + Math.max(0, t - a.when)
  const c = a.cycle
  return c && p >= c.end ? c.start + ((p - c.start) % (c.end - c.start)) : p
}

/** Calada: pelo mudo dela ou pelo solo de outra (a regra de sempre do Separador). */
export function silenced(id: string, states: Readonly<Record<string, MixState | undefined>>): boolean {
  const s = states[id]
  if (!s) return false
  return s.muted || (!s.soloed && Object.values(states).some((x) => x?.soloed))
}

const EMPTY: EngineSnapshot = { playing: false, waiting: false, duration: 0, status: {}, progress: 0 }

interface TrackNodes { gain: GainNode; pan: StereoPannerNode; meter: AnalyserNode }
interface LiveTrack {
  track: EngineTrack
  buffer: AudioBuffer | null
  /** De qual áudio é o `buffer`: na troca do click, o de antes toca até o novo chegar. */
  bufferKey: string | null
  /** O mesmo áudio com silêncio no fim, só pra faixa mais curta que o ciclo. */
  padded: AudioBuffer | null
  nodes: TrackNodes | null
  source: AudioBufferSourceNode | null
}

const defaultContext = (): AudioContext =>
  new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()

export class MixEngine {
  private readonly o: MixEngineOptions
  private readonly loader: TrackLoader
  private readonly tracks = new Map<string, LiveTrack>()
  private readonly listeners = new Set<() => void>()
  private readonly window = new Float32Array(1024)
  private ctx: AudioContext | null = null
  private bus: { env: GainNode; master: GainNode; meter: AnalyserNode } | null = null
  private snapshot: EngineSnapshot = EMPTY
  private states: Readonly<Record<string, MixState | undefined>> = {}
  private masterGain = 1
  private cycle: EngineCycle | null = null
  private position = 0
  private anchor: Anchor | null = null
  /** Até a troca agendada chegar, a posição ainda é a de antes. */
  private before: Anchor | null = null
  /** A pessoa quer a música tocando (a pausa no meio da espera desiste). */
  private wanted = false

  constructor(o: MixEngineOptions) {
    this.o = o
    this.loader = new TrackLoader({
      context: () => this.context(),
      fetchImpl: o.fetchImpl,
      memory: o.memory,
      onStatus: (id, s) => this.emit({ status: { ...this.snapshot.status, [id]: s } }),
      onReady: (id, key, buffer) => this.arrived(id, key, buffer),
      onProgress: (progress) => { if (progress !== this.snapshot.progress) this.emit({ progress }) },
    })
  }

  // ───────── Retrato ─────────

  getSnapshot = (): EngineSnapshot => this.snapshot
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  private emit(patch: Partial<EngineSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach((fn) => fn())
  }

  // ───────── Faixas ─────────

  /** As faixas da separação, na ordem de carregar. Mesma `key`: a que já está aqui continua como está. */
  setTracks(list: readonly EngineTrack[]): void {
    const keep = new Set(list.map((t) => t.id))
    for (const [id, live] of this.tracks) if (!keep.has(id)) this.removeTrack(id, live)
    for (const track of list) {
      const live = this.tracks.get(track.id)
      const same = live?.track.key === track.key
      if (live) live.track = track
      else this.tracks.set(track.id, { track, buffer: null, bufferKey: null, padded: null, nodes: null, source: null })
      if (same) this.loader.moved(track)
      else this.loader.add(track)
    }
  }

  /** Baixa de novo a faixa que falhou. */
  retry(id: string): void {
    const live = this.tracks.get(id)
    if (live) this.loader.add(live.track)
  }

  private removeTrack(id: string, live: LiveTrack): void {
    this.loader.remove(id)
    this.stopSource(live)
    for (const n of live.nodes ? Object.values(live.nodes) : []) (n as AudioNode).disconnect()
    this.tracks.delete(id)
    const status = { ...this.snapshot.status }
    delete status[id]
    this.emit({ status, duration: this.measure() })
  }

  private arrived(id: string, key: string, buffer: AudioBuffer): void {
    const live = this.tracks.get(id)
    if (!live || live.track.key !== key) return
    live.buffer = buffer
    live.bufferKey = key
    live.padded = null
    this.wire(live)
    this.applyMix(live, true)
    const duration = this.measure()
    if (duration !== this.snapshot.duration) this.emit({ duration })
    if (this.anchor && this.ctx) {
      // Tocando: entra (ou troca com o áudio de antes) no ponto em que a música vai estar nesse instante.
      const when = this.startTime()
      const at = this.positionAt(when)
      this.stopSource(live, when)
      this.startSource(live, when, at, this.anchor.cycle)
    } else if (this.wanted) {
      void this.play()
    }
  }

  /** A duração da música: a da faixa mais comprida, sem contar o click e a voz guia quando há outras. */
  private measure(): number {
    const ready = [...this.tracks.values()].filter((t) => t.buffer)
    const songs = ready.filter((t) => !t.track.generated)
    const max = Math.max(0, ...(songs.length > 0 ? songs : ready).map((t) => t.buffer!.duration))
    // Com o áudio solto (unload), a duração continua a de antes.
    return max > 0 ? max : this.tracks.size > 0 ? this.snapshot.duration : 0
  }

  /** O áudio da faixa; nulo enquanto o dela não chegou (também na troca, com o de antes ainda tocando). */
  bufferOf(id: string): AudioBuffer | null {
    const live = this.tracks.get(id)
    return live && live.bufferKey === live.track.key ? live.buffer : null
  }
  nodesFor(id: string): TrackNodes | null { return this.tracks.get(id)?.nodes ?? null }

  // ───────── Mixer ─────────

  setMix(states: Readonly<Record<string, MixState | undefined>>, master: number): void {
    this.states = states
    this.masterGain = master
    for (const live of this.tracks.values()) this.applyMix(live)
    if (this.ctx && this.bus) this.bus.master.gain.setTargetAtTime(master, this.ctx.currentTime, SMOOTH)
  }

  private applyMix(live: LiveTrack, now = false): void {
    const s = this.states[live.track.id]
    if (!this.ctx || !live.nodes) return
    const t = this.ctx.currentTime
    const put = (p: AudioParam, v: number) => (now ? p.setValueAtTime(v, t) : p.setTargetAtTime(v, t, SMOOTH))
    put(live.nodes.gain.gain, !s ? 1 : silenced(live.track.id, this.states) ? 0 : s.volume)
    put(live.nodes.pan.pan, s?.pan ?? 0)
  }

  // ───────── Transporte ─────────

  get playing(): boolean { return this.anchor !== null }

  async play(): Promise<void> {
    if (this.tracks.size === 0) return
    this.wanted = true
    const ctx = this.context()
    // No iPhone, toca mesmo com a chave do silencioso, como um app de música. Só aqui, e não ao abrir: o modo
    // é do aparelho inteiro, e a VS pode estar tocando no palco por trás.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    if (session) { try { session.type = 'playback' } catch { /* versão antiga do iOS */ } }
    // No iPhone o áudio só acorda dentro do toque, e agendar antes de o relógio andar deixa tudo mudo.
    if (ctx.state !== 'running') {
      try { await ctx.resume() } catch (e) { console.error('[Separação] o navegador não liberou o áudio', e) }
    }
    if (!this.wanted || this.anchor) return
    if (![...this.tracks.values()].some((t) => t.buffer)) {
      this.emit({ waiting: true })
      return
    }
    const c = this.effectiveCycle()
    let from = this.position >= this.snapshot.duration - END_GAP ? 0 : this.position
    if (c && (from < c.start - 0.01 || from >= c.end - 0.01)) from = c.start
    this.begin(from, c)
    this.emit({ playing: true, waiting: false })
  }

  pause(): void {
    const at = this.now()
    this.wanted = false
    this.halt()
    this.position = at
    if (this.snapshot.playing || this.snapshot.waiting) this.emit({ playing: false, waiting: false })
  }

  seek(t: number): void {
    this.position = Math.min(Math.max(0, t), this.snapshot.duration)
    if (!this.anchor) return
    const c = this.effectiveCycle()
    const outside = c && (this.position < c.start - 0.01 || this.position >= c.end - 0.01)
    this.begin(outside ? c.start : Math.min(this.position, Math.max(0, this.snapshot.duration - END_GAP)), c)
  }

  /** O trecho que o LOOP repete; nulo com ele desligado. Tocando, entra sem parar. */
  setCycle(cycle: EngineCycle | null): void {
    this.cycle = cycle
    if (!this.anchor || !this.ctx) return
    const c = this.effectiveCycle()
    const when = this.startTime()
    const at = this.positionAt(when)
    if (c && (at < c.start || at >= c.end)) this.begin(c.start, c)
    else this.begin(at, c, when)
  }

  /** O ponto da música que está sendo ouvido agora (desconta o atraso da saída: caixa Bluetooth, por exemplo). */
  now(): number {
    if (!this.anchor || !this.ctx) return this.position
    return this.positionAt(this.ctx.currentTime - (this.ctx.outputLatency || 0))
  }

  private positionAt(t: number): number {
    const a = this.before && this.anchor && t < this.anchor.when ? this.before : this.anchor
    return a ? Math.min(positionOf(a, t), this.snapshot.duration) : this.position
  }

  /** Chegou no fim? A tela chama a cada quadro; com a aba escondida quem avisa é o nó. */
  checkEnd(): void {
    if (!this.anchor || this.anchor.cycle || !this.ctx) return
    if (positionOf(this.anchor, this.ctx.currentTime - (this.ctx.outputLatency || 0)) < this.snapshot.duration - 0.005) return
    this.wanted = false
    this.halt()
    this.position = 0
    this.emit({ playing: false, waiting: false })
    this.o.onEnded?.()
  }

  // ───────── Agendar ─────────

  /** O próximo instante de começar, numa amostra cheia (fora dela o navegador interpola o som). */
  private startTime(): number {
    const ctx = this.context()
    return Math.ceil((ctx.currentTime + LEAD) * ctx.sampleRate) / ctx.sampleRate
  }

  /** Todas as faixas no ponto `position`, no mesmo instante. Com `when`, é a continuação do que já toca. */
  private begin(position: number, cycle: EngineCycle | null, when?: number): void {
    const ctx = this.context()
    const follows = when !== undefined
    const at = when ?? this.startTime()
    for (const live of this.tracks.values()) {
      this.stopSource(live, at)
      this.startSource(live, at, position, cycle)
    }
    this.before = follows ? this.anchor : null
    this.anchor = { when: at, position, cycle }
    if (follows) return
    // Salto: o som desce e sobe em volta dele.
    const env = this.output().env.gain
    env.cancelScheduledValues(ctx.currentTime)
    env.setTargetAtTime(0, Math.max(ctx.currentTime, at - FADE * 2), FADE / 3)
    env.setValueAtTime(0, at)
    env.linearRampToValueAtTime(1, at + FADE)
  }

  private startSource(live: LiveTrack, when: number, position: number, cycle: EngineCycle | null): void {
    const buffer = cycle ? this.longEnough(live, cycle.end) : live.buffer
    if (!buffer || !live.nodes || !this.ctx || position >= buffer.duration) return
    const node = this.ctx.createBufferSource()
    node.buffer = buffer
    if (cycle) {
      node.loop = true
      node.loopStart = cycle.start
      node.loopEnd = cycle.end
    }
    node.connect(live.nodes.gain)
    node.onended = () => {
      if (live.source !== node) return
      this.checkEnd()
      // O nó acaba antes de o fim ser ouvido (o atraso da saída): confere de novo, também com a aba escondida.
      if (this.anchor && this.ctx) setTimeout(() => this.checkEnd(), (this.ctx.outputLatency || 0) * 1000 + 30)
    }
    node.start(when, position)
    live.source = node
  }

  private stopSource(live: LiveTrack, when?: number): void {
    const node = live.source
    live.source = null
    if (!node) return
    node.onended = null
    try { node.stop(when ?? 0) } catch { /* ainda não tinha começado */ }
    // Parando já, sai do grafo; parando adiante, o navegador solta o nó quando ele acaba.
    if (when === undefined) node.disconnect()
  }

  /** O ciclo que toca: termina onde a mais curta das faixas "do mesmo tamanho" termina, em amostras cheias. */
  private effectiveCycle(): EngineCycle | null {
    if (!this.cycle) return null
    const { start } = this.cycle
    let { end } = this.cycle
    let rate = 0
    for (const { buffer } of this.tracks.values()) {
      if (!buffer) continue
      rate = buffer.sampleRate
      if (buffer.duration < end && buffer.duration > end - SAME_END) end = buffer.duration
    }
    if (rate === 0) return null
    const frames = [Math.round(start * rate), Math.floor(end * rate + 1e-6)]
    return frames[1] - frames[0] > rate * 0.05 ? { start: frames[0] / rate, end: frames[1] / rate } : null
  }

  /** A faixa com pelo menos `end` segundos: a mais curta daria a volta antes das outras. */
  private longEnough(live: LiveTrack, end: number): AudioBuffer | null {
    const b = live.buffer
    if (!b || !this.ctx || b.duration >= end - 1e-6) return b
    if (live.padded && live.padded.duration >= end - 1e-6) return live.padded
    const out = this.ctx.createBuffer(b.numberOfChannels, Math.ceil(Math.max(end, this.snapshot.duration) * b.sampleRate), b.sampleRate)
    for (let c = 0; c < b.numberOfChannels; c++) out.copyToChannel(b.getChannelData(c), c)
    live.padded = out
    return out
  }

  /** Cala tudo, com a descida curta que não estala. */
  private halt(): void {
    this.anchor = null
    this.before = null
    if (!this.ctx || !this.bus) return
    const t = this.ctx.currentTime
    const env = this.bus.env.gain
    env.cancelScheduledValues(t)
    env.setTargetAtTime(0, t, FADE / 3)
    for (const live of this.tracks.values()) this.stopSource(live, t + FADE * 2)
  }

  // ───────── Grafo e nível ─────────

  private context(): AudioContext {
    this.ctx ??= (this.o.createContext ?? defaultContext)()
    return this.ctx
  }

  private output(): NonNullable<MixEngine['bus']> {
    if (!this.bus) {
      const ctx = this.context()
      const bus = { env: ctx.createGain(), master: ctx.createGain(), meter: ctx.createAnalyser() }
      bus.meter.fftSize = 1024
      bus.master.gain.value = this.masterGain
      bus.env.connect(bus.master)
      bus.master.connect(bus.meter)
      bus.meter.connect(ctx.destination)
      this.bus = bus
    }
    return this.bus
  }

  private wire(live: LiveTrack): void {
    if (live.nodes) return
    const ctx = this.context()
    const nodes: TrackNodes = { gain: ctx.createGain(), pan: ctx.createStereoPanner(), meter: ctx.createAnalyser() }
    nodes.meter.fftSize = 1024
    nodes.gain.connect(nodes.pan)
    nodes.pan.connect(nodes.meter)
    nodes.meter.connect(this.output().env)
    live.nodes = nodes
  }

  private peak(meter: AnalyserNode | undefined): number {
    if (!meter) return 0
    meter.getFloatTimeDomainData(this.window)
    let p = 0
    for (let i = 0; i < this.window.length; i++) {
      const v = this.window[i]
      if (v > p) p = v
      else if (-v > p) p = -v
    }
    return Math.min(1, Math.max(0, (20 * Math.log10(p + 1e-7) + METER_FLOOR_DB) / METER_FLOOR_DB))
  }
  /** Nível de 0 a 1 da faixa, depois do volume dela (a tela lê a cada quadro). */
  level(id: string): number { return this.peak(this.tracks.get(id)?.nodes?.meter) }
  masterLevel(): number { return this.peak(this.bus?.meter) }

  // ───────── Memória ─────────

  /** Solta o áudio decodificado e guarda a lista (a ida pro palco num aparelho com pouca memória). */
  unload(): void {
    this.pause()
    this.loader.clear()
    for (const live of this.tracks.values()) {
      this.stopSource(live)
      live.buffer = null
      live.padded = null
    }
    this.emit({ status: Object.fromEntries([...this.tracks.keys()].map((id) => [id, 'esperando' as const])), progress: 0 })
  }

  /** Traz de volta o que o `unload` soltou. */
  reload(): void {
    for (const live of this.tracks.values()) if (!live.buffer) this.loader.add(live.track)
  }

  /** Fim da tela: para o som, cancela os downloads e fecha o contexto. Volta ao começo: dá pra usar de novo. */
  release(): void {
    this.wanted = false
    this.halt()
    this.loader.clear()
    this.tracks.clear()
    this.position = 0
    this.cycle = null
    this.snapshot = EMPTY
    const ctx = this.ctx
    this.ctx = null
    this.bus = null
    if (ctx) void ctx.close().catch(() => { /* já fechado */ })
    // Quem esperava uma faixa chegar não fica preso.
    this.listeners.forEach((fn) => fn())
  }
}
