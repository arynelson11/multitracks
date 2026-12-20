// Levar a separação pro Multitracks (plano de 2026-12-20): as contas puras que a ligação usa
// (useStageLink). O nome, o BPM, o tom e as seções que o palco recebe, as faixas que vão (as da nuvem e
// as locais), o mixer de cada uma, o download tudo ou nada (uma falha derruba o conjunto: nada entra
// pela metade no repertório) e a frase de cada falha. Cada faixa é gravada no aparelho enquanto desce (Ruling
// SEP-memoria, manutenção 2026-11-27) e só a id dela segue pro palco. O fetch e o aparelho entram por
// parâmetro.
import type { SendError } from '../../components/separation/studio/contracts'
import type { SavedSeparation, SavedStem } from '../../hooks/useSeparationLibrary'
import type { ChannelStartState, Marker, SeparationLink } from '../../types'
import { TOO_BIG_NOTE } from '../familyCopy'
import { KEY_NAMES } from '../keyNames'
import { isSectionCue, type SectionCue } from './timeline'
import { sectionColor } from './tracks'

/** Uma faixa já gravada no aparelho (a id é a do canal no repertório) e o nome do arquivo. */
export interface StoredStem { id: string; name: string }

/** Onde as faixas descem: `put` grava no aparelho e devolve a id; `discard` tira as que não vão entrar. */
export interface StemStore {
  put(file: File): Promise<string>
  discard(ids: readonly string[]): Promise<void>
}

export interface StageSeparationMeta { name: string; artist?: string; bpm?: number; originalKey?: string; separation: SeparationLink }

/** O servidor respondeu com erro ao baixar uma faixa (o status vai junto, sep-2 I3). */
export class SeparationFetchError extends Error {
  readonly status: number
  constructor(status: number) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

/** A frase de cada motivo de a música não ter ido pro Multitracks (a janela mostra com Tentar de novo). */
export const SEND_ERROR_TEXT: Readonly<Record<SendError['kind'], string>> = {
  internet: 'Não deu pra baixar as faixas da separação. Confira a internet e tente de novo.',
  sumiu: 'Uma das faixas dessa separação não está mais na nuvem, então ela não vai pro Multitracks. Aqui as outras continuam tocando.',
  'sem-espaco': 'Não tem espaço no aparelho pra levar essa separação. Libere espaço e tente de novo.',
  'grande-demais': TOO_BIG_NOTE,
  falhou: 'Não deu pra pôr essa separação no Multitracks. Tente de novo.',
}

export const sendError = (kind: SendError['kind']): SendError => ({ kind, text: SEND_ERROR_TEXT[kind] })

const errorName = (e: unknown): unknown => (e as { name?: unknown } | null | undefined)?.name

/** Disco cheio (o Safari antigo lança um objeto que não é DOMException, com o mesmo nome). */
export const isQuotaError = (e: unknown): boolean => errorName(e) === 'QuotaExceededError'

/**
 * O que deu errado ao trazer as faixas pro aparelho: disco cheio, faixa que o servidor diz que não
 * existe (4xx), falta de internet (o fetch, ou o corpo que para no meio, lança TypeError ou
 * NetworkError; o 5xx também é de fora) ou, no resto, o aparelho que não gravou.
 */
export function sendErrorOf(e: unknown): SendError {
  if (isQuotaError(e)) return sendError('sem-espaco')
  if (e instanceof SeparationFetchError) return sendError(e.status >= 400 && e.status < 500 ? 'sumiu' : 'internet')
  return sendError(e instanceof TypeError || errorName(e) === 'NetworkError' ? 'internet' : 'falhou')
}

/**
 * Nome "Artista - Música" quando há artista (como a Biblioteca), "Sem título" sem nome. BPM "120"
 * e tom "C" são o padrão sem valor da separação (P6): o palco recebe sem eles e lê sozinho. O 120
 * escolhido ou medido na tela dela (`bpmChosen`, sepPrefs.ts) é valor e vai.
 */
export function separationStageMeta(sep: SavedSeparation, bpmChosen = false): StageSeparationMeta {
  const title = sep.songName?.trim() || 'Sem título'
  const artist = sep.artist?.trim() || undefined
  const n = Number(sep.bpm)
  const bpm = (sep.bpm !== '120' || bpmChosen) && sep.bpm?.trim() !== '' && Number.isFinite(n) && n >= 20 && n <= 300 ? n : undefined
  const originalKey = sep.songKey && sep.songKey !== 'C' && KEY_NAMES.includes(sep.songKey) ? sep.songKey : undefined
  return {
    name: artist ? `${artist} - ${title}` : title,
    artist,
    bpm,
    originalKey,
    separation: { id: sep.id, createdAt: sep.createdAt },
  }
}

/** As seções marcadas como o palco guarda: as mesmas da linha SEÇÕES, na cor que têm aqui. A contagem e as dinâmicas não vão. */
export function separationMarkers(cues: readonly SectionCue[]): Marker[] {
  return cues.filter(isSectionCue).sort((a, b) => a.time - b.time).map((c) => ({ id: c.id, time: c.time, label: c.label, color: sectionColor(c.label) }))
}

/**
 * As mesmas seções nos mesmos lugares dão o mesmo texto, vazio sem nenhuma. Diz se elas mudaram aqui
 * depois de levadas e se alguém mexeu nelas no palco: a letra escrita numa seção de lá também conta.
 */
export function sectionsKey(list: readonly Pick<Marker, 'time' | 'label' | 'lyrics'>[]): string {
  const valid = list.filter((m) => m != null && Number.isFinite(m.time)).sort((a, b) => a.time - b.time)
  return valid.length === 0 ? '' : JSON.stringify(valid.map((m) => [Math.round(m.time * 1000), m.label, ...(m.lyrics?.trim() ? [m.lyrics] : [])]))
}

const isLocal = (url: string): boolean => url.startsWith('blob:')

/** As faixas que vão pro Multitracks: as da nuvem e o click e a voz guia que ainda não subiram (locais). */
export function stemsToSend(sep: SavedSeparation): SavedStem[] {
  return sep.stems.filter((s) => isLocal(s.url) || /^https?:\/\//.test(s.url))
}

/** O mixer salvo de cada faixa, na ordem; sem estado, vazio (o motor usa o padrão). */
export function separationChannelStates(stems: readonly SavedStem[]): (ChannelStartState | undefined)[] {
  return stems.map((s) => (s.state ? { volume: s.state.volume, muted: s.state.muted, soloed: s.state.soloed, pan: s.state.pan } : undefined))
}

/**
 * Baixa as faixas uma por vez, cada uma como `<nome>.wav` ("Faixa N" sem nome), com o tipo do
 * arquivo ou `audio/wav`, e grava cada uma no aparelho (`store.put`) antes de pedir a próxima: só
 * uma faixa crua fica na memória por vez (memória do iPad, Ruling SEP-memoria). As locais vão na
 * frente: o endereço delas some uns segundos depois de o canal subir pra nuvem. Devolve as ids e os
 * nomes, na ordem das faixas. Qualquer falha (rede, servidor, gravar no aparelho) ou `abort`, inclusive depois da última,
 * tira do aparelho o que já tinha sido gravado (`store.discard`) e lança: nada entra pela metade.
 */
export async function fetchSeparationStems(
  stems: readonly SavedStem[],
  i: { store: StemStore; fetchImpl?: typeof fetch; signal?: AbortSignal; onProgress?(done: number, total: number): void },
): Promise<StoredStem[]> {
  if (stems.length === 0) throw new Error('Nenhuma faixa pra abrir')
  const doFetch = i.fetchImpl ?? fetch
  const stored: StoredStem[] = []
  const done: StoredStem[] = []
  const order = stems.map((_, n) => n).sort((a, b) => Number(isLocal(stems[b].url)) - Number(isLocal(stems[a].url)))
  const cancelled = () => new DOMException('Cancelado', 'AbortError')
  try {
    i.onProgress?.(0, stems.length)
    for (const n of order) {
      if (i.signal?.aborted) throw cancelled()
      const stem = stems[n]
      const res = await doFetch(stem.url, { signal: i.signal })
      if (!res.ok) throw new SeparationFetchError(res.status)
      const blob = await res.blob()
      if (i.signal?.aborted) throw cancelled()
      const name = `${stem.name?.trim() || `Faixa ${n + 1}`}.wav`
      stored[n] = { id: await i.store.put(new File([blob], name, { type: blob.type || 'audio/wav' })), name }
      done.push(stored[n])
      i.onProgress?.(done.length, stems.length)
    }
    // O Voltar chegou enquanto a última gravava: também não entra.
    if (i.signal?.aborted) throw cancelled()
    return stored
  } catch (e) {
    await i.store.discard(done.map((s) => s.id)).catch((err: unknown) => { console.error('[Separação] não deu pra tirar as faixas gravadas', err) })
    throw e
  }
}

/** Posição da música que veio desta separação no repertório; -1 sem. */
export function findSeparationSong(playlist: readonly { separation?: { id: string } }[], sepId: string): number {
  return playlist.findIndex((s) => s.separation?.id === sepId)
}
