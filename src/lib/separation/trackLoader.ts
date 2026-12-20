// Baixar e decodificar as faixas da separação aberta (plano de 2026-12-20). Uma faixa por vez, da
// internet ao áudio pronto: no celular, duas decodificações juntas já derrubam a página. Uma faixa que
// falha avisa e a fila segue; "Tentar de novo" é só pôr ela na fila outra vez.
//
// Num aparelho com pouca memória a conta é a do palco (memoryBudget.ts): se a música não cabe na taxa
// do aparelho, as faixas são decodificadas numa taxa menor, todas na mesma (com taxas diferentes, o
// ciclo não voltaria na mesma amostra em todas).
import { bytesFor, fits, type MemoryClass } from '../memoryBudget'

/** `key` diz qual áudio é: a mesma faixa que só trocou de endereço não é baixada de novo. */
export interface LoaderTrack { id: string; key: string; url: string; /** Click e voz guia: um lado só. */ generated?: boolean }
export type TrackStatus = 'esperando' | 'carregando' | 'pronta' | 'falhou'

const LOWER_RATES: readonly number[] = [44100, 32000, 24000, 16000]

/** A maior taxa em que a música cabe no teto do aparelho (com o arquivo que está sendo lido); a menor, se nenhuma cabe. */
export function decodeRate(i: { seconds: number; sides: number; contextRate: number; memory: MemoryClass | null; fileBytes: number }): number {
  const { memory } = i
  if (!memory) return i.contextRate
  const rates = [i.contextRate, ...LOWER_RATES.filter((r) => r < i.contextRate)]
  return rates.find((r) => fits(bytesFor(i.seconds, r, i.sides) + i.fileBytes, memory)) ?? rates[rates.length - 1]
}

export interface TrackLoaderOptions {
  /** O contexto que toca (decodifica na taxa dele). */
  context(): BaseAudioContext
  /** Contexto só de decodificar, em outra taxa. */
  decoderFor?(rate: number): BaseAudioContext
  fetchImpl?: typeof fetch
  memory: MemoryClass | null
  onStatus(id: string, status: TrackStatus): void
  onReady(id: string, key: string, buffer: AudioBuffer): void
  /** De 0 a 1, contando todas as faixas pedidas. */
  onProgress(fraction: number): void
}

const offlineDecoder = (rate: number): BaseAudioContext => {
  const Offline = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext
  return new Offline(2, 1, rate)
}

/** Parte do andamento de uma faixa que é baixar; o resto é decodificar. */
const DOWNLOAD_SHARE = 0.9

/** O corpo da resposta num Blob (fora da memória do JavaScript), contando quanto já desceu. */
async function readBody(res: Response, onPart: (fraction: number) => void): Promise<Blob> {
  const total = Number(res.headers?.get('content-length')) || 0
  if (!res.body || total <= 0) return res.blob()
  const parts: BlobPart[] = []
  let got = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return new Blob(parts)
    parts.push(value)
    got += value.length
    onPart(Math.min(1, got / total))
  }
}

export class TrackLoader {
  private readonly o: TrackLoaderOptions
  private readonly wanted = new Map<string, LoaderTrack>()
  private readonly settled = new Set<string>()
  private queue: LoaderTrack[] = []
  private running: { track: LoaderTrack; ctrl: AbortController } | null = null
  private part = 0
  /** A taxa de todas as faixas, decidida na primeira que abre. */
  rate: number | null = null

  constructor(o: TrackLoaderOptions) { this.o = o }

  /** Pede a faixa (nova, com outro áudio, ou de novo depois de falhar). */
  add(track: LoaderTrack): void {
    this.drop(track.id)
    this.wanted.set(track.id, track)
    // O canal gerado aqui já está no aparelho: não espera as faixas que ainda vão descer da internet.
    if (track.url.startsWith('blob:')) this.queue.unshift(track)
    else this.queue.push(track)
    this.o.onStatus(track.id, 'esperando')
    this.report()
    void this.next()
  }

  /** O mesmo áudio mudou de endereço (o canal que subiu pra nuvem): se ainda está na fila, desce do novo. */
  moved(track: LoaderTrack): void {
    const waiting = this.wanted.get(track.id)
    if (waiting?.key === track.key) waiting.url = track.url
  }

  remove(id: string): void {
    this.drop(id)
    this.wanted.delete(id)
    this.report()
  }

  /** Larga tudo: o que está no ar é cancelado e nada mais chega. */
  clear(): void {
    this.wanted.clear()
    this.settled.clear()
    this.queue = []
    this.running?.ctrl.abort()
    this.rate = null
  }

  /** Sem esta faixa na fila, nem no ar, nem contada como resolvida. */
  private drop(id: string): void {
    this.queue = this.queue.filter((t) => t.id !== id)
    this.settled.delete(id)
    if (this.running?.track.id === id) this.running.ctrl.abort()
  }

  private report(): void {
    const total = this.wanted.size
    const live = this.running && this.wanted.get(this.running.track.id) === this.running.track ? this.part : 0
    this.o.onProgress(total === 0 ? 1 : Math.min(1, (this.settled.size + live) / total))
  }

  private async next(): Promise<void> {
    if (this.running) return
    const track = this.queue.shift()
    if (!track) return
    const ctrl = new AbortController()
    this.running = { track, ctrl }
    this.part = 0
    const current = () => !ctrl.signal.aborted && this.wanted.get(track.id) === track
    this.o.onStatus(track.id, 'carregando')
    try {
      const res = await (this.o.fetchImpl ?? fetch)(track.url, { signal: ctrl.signal })
      if (!res.ok) throw new Error(`HTTP ${res.status} ao baixar a faixa`)
      const file = await readBody(res, (f) => { this.part = f * DOWNLOAD_SHARE; if (current()) this.report() })
      const buffer = current() ? await this.decode(file, current) : null
      if (buffer && current()) {
        this.settled.add(track.id)
        this.o.onStatus(track.id, 'pronta')
        this.o.onReady(track.id, track.key, buffer)
      }
    } catch (e) {
      if (current()) {
        console.error('[Separação] a faixa não carregou:', track.id, e)
        this.settled.add(track.id)
        this.o.onStatus(track.id, 'falhou')
      }
    }
    this.running = null
    this.part = 0
    this.report()
    void this.next()
  }

  private async decode(file: Blob, current: () => boolean): Promise<AudioBuffer> {
    const ctx = this.o.context()
    if (this.rate !== null) return this.decodeAt(this.rate, file)
    // A duração só se sabe abrindo: a primeira abre na taxa do aparelho e, se a música não couber
    // assim, é aberta de novo na taxa que cabe (o arquivo continua no Blob).
    const first = await ctx.decodeAudioData(await file.arrayBuffer())
    // Ninguém mais espera esta faixa: a taxa fica por decidir, com as faixas que houver.
    if (!current()) return first
    const sides = [...this.wanted.values()].reduce((n, t) => n + (t.generated ? 1 : 2), 0)
    const rate = decodeRate({ seconds: first.duration, sides, contextRate: ctx.sampleRate, memory: this.o.memory, fileBytes: file.size })
    this.rate = rate
    return rate === ctx.sampleRate ? first : this.decodeAt(rate, file)
  }

  private async decodeAt(rate: number, file: Blob): Promise<AudioBuffer> {
    const ctx = this.o.context()
    return (rate === ctx.sampleRate ? ctx : (this.o.decoderFor ?? offlineDecoder)(rate)).decodeAudioData(await file.arrayBuffer())
  }
}
