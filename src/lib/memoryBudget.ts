// A conta do peso da música na memória e os tetos por classe de aparelho (T1 do perfil de pouca
// memória, plano de 2026-11-29). Puro. O motor faz a conta na montagem por família (T3): junta só
// quando a música faixa por faixa passa do teto.
//
// O áudio decodificado fica em Float32 (4 bytes por amostra), na taxa do contexto de áudio. MB aqui
// é 1.000.000 de bytes, a mesma conta do levantamento: 6:00 a 48 kHz dá 69 MB por lado e 138 MB
// por faixa estéreo.
import { planGroups, type GroupMember } from './familyGroups'
import type { DeviceClass } from './memoryProfile'
import type { OutputPlan } from './stageContracts'

// Classe da saída. Lado fixo ("Click e Guia separados", o "trocado" e o "Tudo junto" com o pan
// automático): a VS vai inteira pra um lado e o grupo monta com 1 lado. Knob ("Tudo junto" sem o
// pan automático, a VS de "4 ou mais"): o pan de cada faixa vale e o grupo monta com 2 lados.
export type PanClass = 'fixo' | 'knob'

export type MemoryClass = Exclude<DeviceClass, 'computador'>

export const GROUP_SIDES: Readonly<Record<PanClass, number>> = Object.freeze({ fixo: 1, knob: 2 })

/**
 * A classe da saída pelo plano e pelo pan automático, com a mesma regra do pan efetivo do motor
 * (channelPanFor e effectivePan em outputPlan.ts): em "Click e Guia separados" (e o trocado) a VS
 * vai pro lado dela, e em "Tudo junto" com o pan automático vai pro lado do PA; nos dois o knob não
 * vale e a classe é `fixo`. "Tudo junto" sem o pan automático e a VS de "4 ou mais" usam o knob.
 */
export function panClassFor(plan: Pick<OutputPlan, 'mode'>, autoPan: boolean): PanClass {
  return plan.mode === 'split2' || (plan.mode === 'stereo' && autoPan) ? 'fixo' : 'knob'
}

// Tetos provisórios, num lugar só, até a medida no iPad 9 (Fase 0 da T5).
export const CEILING_MB: Readonly<Record<MemoryClass, number>> = Object.freeze({ ipad: 1100, celular: 700 })

const BYTES_PER_SAMPLE = 4
const MB = 1_000_000
// Faixa antes de decodificar: conta com 2 lados, porque ainda não se sabe se ela é mono.
const TRACK_SIDES = 2

const isPositive = (n: number) => Number.isFinite(n) && n > 0

/** Bytes do áudio decodificado: amostras (a fração conta inteira) x lados x 4. Inválido ou zero dá 0. */
export function bytesFor(seconds: number, sampleRate: number, sides: number): number {
  if (!isPositive(seconds) || !isPositive(sampleRate) || !isPositive(sides)) return 0
  return Math.ceil(seconds * sampleRate) * sides * BYTES_PER_SAMPLE
}

export interface SongEstimate {
  // Como hoje: cada faixa separada, com 2 lados.
  perTrack: number
  // Com as famílias juntas: cada grupo com os lados da classe da saída e cada faixa sozinha (Click,
  // Guia, família de uma faixa só) com 2 lados.
  grouped: Record<PanClass, number>
  // Canais da música juntando: grupos mais faixas sozinhas.
  groupedChannels: number
}

/**
 * O peso da música antes de decodificar, pela duração (a do registro) e pela taxa do contexto. A
 * família vem dos nomes e papéis, sem precisar do áudio. Duração 0 (música nova) dá 0: quem chama
 * mede a primeira faixa.
 */
export function estimateSong(channels: readonly GroupMember[], seconds: number, sampleRate: number): SongEstimate {
  const { groupOf, alone } = planGroups(channels)
  const groups = new Set(Object.values(groupOf)).size
  const track = bytesFor(seconds, sampleRate, TRACK_SIDES)
  const aloneBytes = alone.length * track
  const groupedFor = (cls: PanClass) => aloneBytes + groups * bytesFor(seconds, sampleRate, GROUP_SIDES[cls])
  return {
    perTrack: channels.length * track,
    grouped: { fixo: groupedFor('fixo'), knob: groupedFor('knob') },
    groupedChannels: alone.length + groups,
  }
}

/** Cabe no teto da classe do aparelho (até o teto, inclusive). Conta inválida nunca cabe. */
export function fits(bytes: number, cls: MemoryClass): boolean {
  return Number.isFinite(bytes) && bytes <= CEILING_MB[cls] * MB
}

/** O pouco de AudioBuffer que a conta lê. */
export interface DecodedSize { length: number; numberOfChannels: number }

/**
 * O peso da música com o click gerado (T4), no perfil de pouca memória: os canais que a música já
 * tem na memória, mais as cópias que vão pro plano do click (1 lado cada, a média dos lados) e o
 * canal novo do click (mono, do tamanho da música). Quem chama compara com o teto (`fits`) antes de
 * copiar qualquer coisa.
 */
export function generatedClickBytes(channels: readonly DecodedSize[], planSources: readonly DecodedSize[], clickSeconds: number, sampleRate: number): number {
  const held = channels.reduce((sum, b) => sum + Math.max(0, b.length) * Math.max(0, b.numberOfChannels) * BYTES_PER_SAMPLE, 0)
  const copies = planSources.reduce((sum, b) => sum + Math.max(0, b.length) * BYTES_PER_SAMPLE, 0)
  return held + copies + bytesFor(clickSeconds, sampleRate, 1)
}

/** Como a música abre no perfil (T5): faixa por faixa, com as famílias juntas, ou grande demais (o aviso). */
export type SongFit = 'faixas' | 'juntar' | 'grande'

/**
 * A decisão da música no perfil de pouca memória, antes de decodificar (pela duração do registro) ou
 * na primeira faixa (música nova). A conta é o que fica na memória (faixa por faixa, 2 lados cada; ou
 * juntando, pela classe da saída) mais o pico da montagem: uma faixa decodificada solta (2 lados) e o
 * arquivo dela (o maior da música, lido inteiro antes do decode). Cabe faixa por faixa: abre assim;
 * senão, cabe juntando: junta; senão, grande demais.
 */
export function songFit(channels: readonly GroupMember[], seconds: number, sampleRate: number, panClass: PanClass, cls: MemoryClass, largestFileBytes: number): SongFit {
  const estimate = estimateSong(channels, seconds, sampleRate)
  const peak = bytesFor(seconds, sampleRate, TRACK_SIDES) + (Number.isFinite(largestFileBytes) && largestFileBytes > 0 ? largestFileBytes : 0)
  if (fits(estimate.perTrack + peak, cls)) return 'faixas'
  if (fits(estimate.grouped[panClass] + peak, cls)) return 'juntar'
  return 'grande'
}
