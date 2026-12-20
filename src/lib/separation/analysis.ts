// Quem pede as contas pesadas da Separação ao Worker (medir a grade, achar as seções) e copia as
// amostras pra ele aos pedaços, cedendo a vez à tela. Sem Worker (navegador antigo, testes), faz a
// mesma conta aqui. No aparelho com pouca memória vai um lado só (a média), pra não dobrar a faixa.
import SeparationWorker from '../../workers/separationWorker?worker&inline'
import { handleSeparationRequest, type SeparationResponse, type SeparationTask } from '../../workers/separationWorker'
import { makeSliceYield } from '../../components/stage/wavePeaks'
import type { BeatGrid } from '../beatGrid'
import type { VoiceCue } from './voiceGuide'

type Source = Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'sampleRate' | 'getChannelData'>

export interface Analyst {
  grid(buffer: Source, opts: { nearBpm?: number; beatsPerBar: number }): Promise<BeatGrid>
  cues(buffer: Source, bpm: string): Promise<VoiceCue[]>
  dispose(): void
}

const CHUNK = 1 << 18

/** Cópia das amostras (o áudio original continua tocando), todos os lados ou a média deles. */
export async function copySamples(buffer: Source, mono: boolean, yieldIfDue = makeSliceYield()): Promise<Float32Array[]> {
  const sides = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c))
  const out = mono && sides.length > 1 ? [new Float32Array(buffer.length)] : sides.map((d) => new Float32Array(d.length))
  for (let i = 0; i < buffer.length; i += CHUNK) {
    const end = Math.min(buffer.length, i + CHUNK)
    if (out.length === sides.length) sides.forEach((d, c) => out[c].set(d.subarray(i, end), i))
    else for (const d of sides) for (let k = i; k < end; k++) out[0][k] += d[k] / sides.length
    const pause = yieldIfDue()
    if (pause) await pause
  }
  return out
}

export function createAnalyst(o: { mono: boolean }): Analyst {
  let worker: Worker | null = null
  let next = 1
  /** Quantas vezes fechou: o pedido que ainda copiava o áudio nessa hora não abre outro Worker. */
  let closed = 0
  const calls = new Map<number, { ok(r: SeparationResponse): void; no(e: Error): void }>()
  const drop = (why: Error) => {
    worker?.terminate()
    worker = null
    const waiting = [...calls.values()]
    calls.clear()
    for (const c of waiting) c.no(why)
  }
  const samples = async (buffer: Source): Promise<Float32Array[]> => {
    const before = closed
    const channels = await copySamples(buffer, o.mono)
    if (before !== closed) throw new Error('a tela fechou')
    return channels
  }
  const ask = async (task: SeparationTask): Promise<SeparationResponse> => {
    const id = next++
    // `?worker&inline` é trocado pelo construtor do Worker no pacote; sem o Vite, o padrão do módulo é nulo.
    if (typeof Worker === 'undefined' || typeof SeparationWorker !== 'function') {
      await new Promise((r) => setTimeout(r, 0))
      return handleSeparationRequest({ ...task, id })
    }
    if (!worker) {
      worker = new SeparationWorker({ name: 'separacao' })
      worker.onmessage = (e: MessageEvent<SeparationResponse>) => { calls.get(e.data.id)?.ok(e.data); calls.delete(e.data.id) }
      worker.onerror = () => drop(new Error('a conta parou no meio'))
    }
    const w = worker
    return new Promise((ok, no) => {
      calls.set(id, { ok, no })
      w.postMessage({ ...task, id }, task.channels.map((c) => c.buffer as ArrayBuffer))
    })
  }
  return {
    async grid(buffer, opts) {
      const r = await ask({ kind: 'grade', channels: await samples(buffer), sampleRate: buffer.sampleRate, ...opts })
      if (r.kind !== 'grade') throw new Error(r.kind === 'erro' ? r.message : 'resposta trocada')
      return r.grid
    },
    async cues(buffer, bpm) {
      const r = await ask({ kind: 'secoes', channels: await samples(buffer), sampleRate: buffer.sampleRate, bpm })
      if (r.kind !== 'secoes') throw new Error(r.kind === 'erro' ? r.message : 'resposta trocada')
      return r.cues
    },
    dispose: () => { closed += 1; drop(new Error('a tela fechou')) },
  }
}
