// Ajudante dos testes da separação aberta: o aparelho (áudio, internet e endereços locais), a nuvem e o
// analista de mentira. O motor, o carregador das faixas e as ondas são os de verdade. Não entra no app.
//
// Um segundo de faixa ocupa 10 bytes: o tamanho do arquivo diz quanto ela dura.
import type { BeatGrid } from '../../lib/beatGrid'
import type { Analyst } from '../../lib/separation/analysis'
import type { VoiceCue } from '../../lib/separation/voiceGuide'
import { FakeAudioBuffer, FakeAudioContext, nodesOf, type FakeAudioBufferSourceNode } from '../../test/fakeAudio'
import type { SeparationSource } from './useSeparationTracks'

export const SONG_SECONDS = 20
const BYTES_PER_SECOND = 10
/** Taxa baixa de propósito: as contas das ondas passam pela música inteira. */
const RATE = 1000

/** Um arquivo de áudio com `seconds` segundos. */
export const audioFile = (seconds = SONG_SECONDS): Blob => new Blob([new Uint8Array(seconds * BYTES_PER_SECOND)], { type: 'audio/wav' })

export interface Gate { promise: Promise<void>; open(): void }
export function gate(): Gate {
  let open!: () => void
  const promise = new Promise<void>((r) => { open = r })
  return { promise, open }
}

type Responder = Pick<Response, 'ok' | 'status' | 'body'> & { headers: Headers; blob(): Promise<Blob>; arrayBuffer(): Promise<ArrayBuffer> }

/** O áudio, a internet e os endereços locais. Um `blob:` que foi solto não abre mais, como no navegador. */
export class FakeDevice {
  readonly contexts: FakeAudioContext[] = []
  /** Tudo o que foi baixado, na ordem. */
  readonly fetched: string[] = []
  /** Os endereços locais vivos. */
  readonly local = new Map<string, Blob>()
  /** Quanto dura a faixa de um endereço (o padrão é SONG_SECONDS). */
  readonly seconds = new Map<string, number>()
  /** Endereços que só respondem quando o teste abrir. */
  readonly held = new Map<string, Gate>()
  /** Endereços que respondem com erro. */
  readonly broken = new Set<string>()
  /** Sem internet: só os endereços locais abrem. */
  offline = false
  private made = 0

  /** Entra no lugar do `AudioContext` do navegador. */
  readonly Context = this.contextClass()
  private contextClass(): new () => FakeAudioContext {
    const { contexts } = this
    return function () {
      const ctx = new FakeAudioContext({ sampleRate: RATE, decode: (data) => new FakeAudioBuffer(1, (data.byteLength / BYTES_PER_SECOND) * RATE, RATE) })
      contexts.push(ctx)
      return ctx
    } as unknown as new () => FakeAudioContext
  }

  readonly fetch = async (input: string, init?: { signal?: AbortSignal }): Promise<Responder> => {
    const url = String(input)
    this.fetched.push(url)
    // O navegador resolve o endereço local no começo do pedido.
    const file = url.startsWith('blob:') ? this.local.get(url) : audioFile(this.seconds.get(url))
    if (!file || (this.offline && !url.startsWith('blob:'))) throw new TypeError('Failed to fetch')
    const { signal } = init ?? {}
    const cancelled = new Promise<void>((r) => { signal?.addEventListener('abort', () => r()) })
    await Promise.race([this.held.get(url)?.promise, ...(this.held.has(url) ? [cancelled] : [])])
    if (signal?.aborted) throw new DOMException('cancelado', 'AbortError')
    const ok = !this.broken.has(url)
    const bytes = async () => new ArrayBuffer(file.size)
    // O Blob do jsdom não tem arrayBuffer(); o dos navegadores tem.
    return { ok, status: ok ? 200 : 500, body: null, headers: new Headers(), blob: async () => Object.assign(file, { arrayBuffer: bytes }), arrayBuffer: bytes }
  }

  readonly createObjectURL = (file: Blob): string => {
    const url = `blob:local/${++this.made}`
    this.local.set(url, file)
    return url
  }
  readonly revokeObjectURL = (url: string): void => { this.local.delete(url) }

  /** Os contextos de áudio que ninguém fechou. */
  openContexts(): FakeAudioContext[] { return this.contexts.filter((c) => c.state !== 'closed') }
  /** O que está tocando (ou agendado) agora, na ordem em que entrou. */
  sounding(): FakeAudioBufferSourceNode[] {
    return this.openContexts().flatMap((c) => nodesOf(c, 'AudioBufferSourceNode')).filter((n) => n.starts.length > 0 && n.stops.length === 0)
  }
  /** Quantas vezes cada endereço foi baixado. */
  timesFetched(url: string): number { return this.fetched.filter((u) => u === url).length }
}

export interface FakeUpload { path: string; file: File; url: string; done(): void; fail(): void }
/**
 * O envio pra nuvem (`uploadToR2`): cada arquivo fica no ar até o teste dizer como terminou. O endereço é
 * o que o servidor dá (api/get-upload-url.ts): as pastas do nome viram parte dele, com a hora na frente.
 */
export class FakeCloud {
  readonly uploads: FakeUpload[] = []
  readonly upload = (folder: string, name: string, file: File): Promise<{ url: string | null; error: string | null }> =>
    new Promise((end) => {
      const path = `${folder}/${name}`
      const url = `https://r2/${folder}/u1/${Date.now()}_${name.replace(/[^a-zA-Z0-9.-]/g, '_')}`
      this.uploads.push({ path, file, url, done: () => end({ url, error: null }), fail: () => end({ url: null, error: 'sem internet' }) })
    })
  /** Fim do teste: nenhum envio fica no ar (a próxima tela da mesma separação continuaria com o canal dele). */
  close(): void { for (const up of this.uploads) up.fail() }
}

export interface GridCall { seconds: number; near: number | undefined; beats: number; ok(g?: Partial<BeatGrid>): void; no(): void }
export interface CuesCall { seconds: number; bpm: string; ok(cues: VoiceCue[]): void; no(): void }
/** O analista: guarda o que pediram, e o teste responde (ou `answer`, na hora). */
export class FakeAnalyst implements Analyst {
  readonly grids: GridCall[] = []
  readonly searches: CuesCall[] = []
  answer: ((call: GridCall) => Partial<BeatGrid>) | null = null
  disposed = 0
  grid: Analyst['grid'] = (buffer, o) => new Promise((ok, no) => {
    const call: GridCall = {
      seconds: buffer.length / buffer.sampleRate, near: o.nearBpm, beats: o.beatsPerBar,
      ok: (g) => ok({ bpm: 98.4, firstBeat: 0.25, downbeat: 0, confidence: 0.9, ...g }), no: () => no(new Error('a conta parou no meio')),
    }
    this.grids.push(call)
    if (this.answer) call.ok(this.answer(call))
  })
  cues: Analyst['cues'] = (buffer, bpm) => new Promise((ok, no) => {
    this.searches.push({ seconds: buffer.length / buffer.sampleRate, bpm, ok, no: () => no(new Error('a conta parou no meio')) })
  })
  dispose = (): void => { this.disposed += 1 }
}

const NAMES: Readonly<Record<string, string>> = { vocals: 'Vocais', drums: 'Bateria', bass: 'Baixo', other: 'Outros/Fx', metronome: 'Metrônomo', voiceguide: 'Voz Guia' }
export const stemUrl = (id: string): string => `https://r2/guardadas/${id}.wav`

/** Uma separação guardada em outubro (a data dela nunca pode virar a de hoje), com as faixas `ids`. */
export function separation(ids: readonly string[] = ['vocals', 'drums', 'bass'], over: Partial<SeparationSource> = {}): SeparationSource {
  return {
    id: 'sep_1', songName: 'Canção de Teste', artist: 'Banda de Teste', bpm: '98', songKey: 'G', createdAt: Date.UTC(2026, 9, 5), voiceCues: [],
    stems: ids.map((id) => ({ id, name: NAMES[id] ?? id, url: stemUrl(id), color: '#06b6d4', state: { muted: false, soloed: false, volume: 1, pan: 0 }, thumb: 'AAAA' })),
    ...over,
  }
}
export const cue = (id: string, time: number, label = 'Verso'): VoiceCue => ({ id, time, label, file: `Song Sections/${label}.wav` })
