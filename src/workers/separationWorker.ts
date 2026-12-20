// Worker das contas pesadas da tela da Separação (plano de 2026-12-20): medir a grade (BPM e o "1",
// até 1 s numa música de 5 minutos) e achar as seções da voz guia. Fora da thread principal, a música
// começa e a tela responde no meio da conta. As funções são as de sempre (mesmos números); a tela manda
// cópias das amostras por transferência. Nasce pelo `?worker&inline`, como o gridWorker (file:// também).
import type { BeatGrid } from '../lib/beatGrid'
import { measureGrid } from '../lib/separation/separatorClick'
import { detectVoiceCues, type VoiceCue } from '../lib/separation/voiceGuide'

export type SeparationTask =
  | { kind: 'grade'; channels: Float32Array[]; sampleRate: number; nearBpm?: number; beatsPerBar: number }
  | { kind: 'secoes'; channels: Float32Array[]; sampleRate: number; bpm: string }
export type SeparationRequest = SeparationTask & { id: number }
export type SeparationResponse =
  | { id: number; kind: 'grade'; grid: BeatGrid }
  | { id: number; kind: 'secoes'; cues: VoiceCue[] }
  | { id: number; kind: 'erro'; message: string }

export function handleSeparationRequest(req: SeparationRequest): SeparationResponse {
  try {
    if (req.kind === 'grade') return { id: req.id, kind: 'grade', grid: measureGrid(req.channels, req.sampleRate, { nearBpm: req.nearBpm, beatsPerBar: req.beatsPerBar }) }
    if (req.kind === 'secoes') {
      const length = req.channels[0]?.length ?? 0
      const source = { numberOfChannels: req.channels.length, length, sampleRate: req.sampleRate, duration: length / req.sampleRate, getChannelData: (c: number) => req.channels[c] as Float32Array<ArrayBuffer> }
      return { id: req.id, kind: 'secoes', cues: detectVoiceCues(source, req.bpm) }
    }
    return { id: (req as { id: number }).id, kind: 'erro', message: 'pedido desconhecido' }
  } catch (e) {
    return { id: req.id, kind: 'erro', message: e instanceof Error ? e.message : String(e) }
  }
}

// Dentro do Worker (sem `window`): responde cada pedido. Importado pela thread principal, não escuta nada.
if (typeof window === 'undefined' && typeof self !== 'undefined') {
  const scope = self as unknown as { onmessage: ((e: MessageEvent<SeparationRequest>) => void) | null; postMessage(m: SeparationResponse): void }
  scope.onmessage = (e) => scope.postMessage(handleSeparationRequest(e.data))
}

// Sem o Vite o import vira este módulo comum e o padrão nulo faz a conta cair na thread principal.
export default null
