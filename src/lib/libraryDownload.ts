// O baixar de uma música da Biblioteca na Nuvem direto pro aparelho (v1.4.27, item 3). Antes as 9
// faixas ficavam na memória até a última descer e só então iam pro aparelho, tudo ou nada: uma falha
// ou uma recarga no meio jogava fora o que já tinha descido. Agora cada faixa vai pra chave dela
// assim que chega (na memória ficam só as que estão descendo, até 4 ao mesmo tempo), o IMPORTAR
// seguinte reaproveita o que já está no aparelho, e o índice da música (o que faz ela contar como no
// aparelho) continua só no fim. O caminho da memória (o disco que encheu no meio) entrega as faixas pro
// palco, que ainda grava a cópia própria dele antes de decodificar: sem espaço nem pra ela, não abre.
import type { CloudSong, CloudStem } from './supabase'
import { beginPartialSong, dropPartialSong, finishPartialSong, holdPartialSong, putPartialStem, readPartialStem, removeCachedSong } from './offlineCache'
import { STEM_PARALLEL, abortError, downloadStem, fetchStemOnce, runQueue } from './stemDownload'

export interface SongDownloadProgress {
  /** O que já chegou de todas as faixas (as reaproveitadas do aparelho contam inteiras). */
  bytes: number
  done: number
  total: number
}

/**
 * `device`: as faixas e o índice estão no aparelho, e o motor lê de lá uma por vez. `memory`: a música
 * não ficou no aparelho e abre da memória (as faixas na ordem do fetchStems), o caminho do `notKept`.
 */
export type SongDownloadResult = { kind: 'device' } | { kind: 'memory'; files: File[] }

/**
 * O aparelho falhou no meio do baixar (a faixa gravada que não volta na leitura, o IndexedDB que caiu):
 * a culpa não é da internet, e a Biblioteca diz que a música não abriu (v1.4.27-fix, item 9).
 */
export class DeviceStorageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeviceStorageError'
  }
}

/**
 * Gravar uma faixa no aparelho tem prazo, como descer (v1.4.27-fix, item 10, revisão do baixar M6): o
 * disco que não responde em 30 s conta como cheio (a faixa e as que faltam ficam na memória).
 */
export const STEM_WRITE_TIMEOUT_MS = 30_000

/** Espera `p`, ou lança o erro do cancelar assim que o sinal abortar: o disco parado não segura o Cancelar. */
function untilAborted<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError())
    signal.addEventListener('abort', onAbort, { once: true })
    p.then(
      (v) => { signal.removeEventListener('abort', onAbort); resolve(v) },
      (e: unknown) => { signal.removeEventListener('abort', onAbort); reject(e) },
    )
  })
}

/** A gravação da faixa com o prazo de 30 s: falso quando o disco não guardou ou não respondeu. */
async function putWithin(write: Promise<boolean>, signal: AbortSignal): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      console.warn('[Biblioteca] o aparelho não respondeu em 30 s ao gravar a faixa; ela e as que faltam ficam na memória')
      resolve(false)
    }, STEM_WRITE_TIMEOUT_MS)
  })
  try {
    return await untilAborted(Promise.race([write, late]), signal)
  } finally {
    clearTimeout(timer)
  }
}

// O que o Cancelar deixa no aparelho sai sozinho, depois de as operações do disco em andamento
// terminarem (apaga depois de gravar), esperando por elas no máximo 30 s: o Cancelar não espera o
// disco. O próximo baixar da mesma música espera essa limpeza antes de começar.
const cleanups = new Map<string, Promise<void>>()

function cleanUpAfterCancel(songId: string, inFlight: Iterable<Promise<unknown>>, wholeSong: boolean): void {
  const ops = [...inFlight]
  const run = (cleanups.get(songId) ?? Promise.resolve())
    .then(async () => {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([Promise.allSettled(ops), new Promise<void>((resolve) => { timer = setTimeout(resolve, STEM_WRITE_TIMEOUT_MS) })])
      clearTimeout(timer)
      // Cancelado no guardar do fim (o índice pode ter entrado): a música sai do aparelho inteira.
      await (wholeSong ? removeCachedSong(songId) : dropPartialSong(songId))
    })
    .catch((e: unknown) => { console.error('[Biblioteca] não deu pra tirar do aparelho o baixar cancelado', e) })
  cleanups.set(songId, run)
  void run.then(() => { if (cleanups.get(songId) === run) cleanups.delete(songId) })
}

/** O nome do arquivo de cada faixa: o nome dela com a extensão do endereço, como antes. */
export function stemFileName(stem: Pick<CloudStem, 'name' | 'file_url'>): string {
  const ext = stem.file_url.split('.').pop() || 'wav'
  return `${stem.name}.${ext}`
}

/** A capa, com o mesmo prazo de 30 s sem byte das faixas; a que não vem fica de fora (a música guarda sem capa). */
async function fetchCover(url: string, signal: AbortSignal): Promise<Blob | null> {
  try {
    return await fetchStemOnce(url, { signal })
  } catch (e) {
    if (signal.aborted) throw abortError()
    console.warn('[Biblioteca] a capa não veio; a música fica no aparelho sem ela', e)
    return null
  }
}

/**
 * Baixa as faixas na fila contínua (até 4, item 1), cada uma com o prazo e as novas tentativas
 * (item 2), e grava cada uma no aparelho assim que chega, com o registro parcial da música. No fim,
 * com todas gravadas, a capa e o índice (`onSaving`, "Guardando no aparelho...").
 *
 * - Retomar: as faixas já gravadas com a mesma id na mesma posição não descem de novo.
 * - O aparelho que enche no meio: a faixa que não gravou e as que faltam ficam na memória; no fim as
 *   gravadas são lidas de volta, o parcial sai e a música abre da memória (`memory`).
 * - O Cancelar da pessoa (`signal`): a função lança o erro do cancelar na hora, sem esperar o disco, e
 *   as faixas parciais saem sozinhas depois (chegando durante o guardar do fim, a música sai inteira).
 * - Gravar cada faixa tem prazo de 30 s: o disco que não responde conta como cheio.
 * - A falha definitiva de uma faixa lança essa falha e deixa o parcial pro próximo IMPORTAR.
 */
export async function downloadSongToDevice(i: {
  songId: string
  /** A música da lista: o índice precisa dela. Sem ela, nada vai pro aparelho (como antes). */
  song: CloudSong | undefined
  stems: readonly CloudStem[]
  signal: AbortSignal
  onProgress(p: SongDownloadProgress): void
  onSaving(): void
}): Promise<SongDownloadResult> {
  // Baixando agora: a limpeza dos 7 dias não mexe nesta música até o fim (marcado antes de qualquer espera).
  const release = holdPartialSong(i.songId)
  try {
    return await downloadHeld(i)
  } finally {
    release()
  }
}

async function downloadHeld(i: Parameters<typeof downloadSongToDevice>[0]): Promise<SongDownloadResult> {
  const { songId, song, stems, signal } = i
  const names = stems.map(stemFileName)
  const total = stems.length
  // As operações do disco deste baixar ainda em andamento: o apagar depois do Cancelar espera por elas.
  const inFlight = new Set<Promise<unknown>>()
  const track = <T,>(p: Promise<T>): Promise<T> => {
    inFlight.add(p)
    const settle = () => { inFlight.delete(p) }
    p.then(settle, settle)
    return p
  }
  // Um Cancelar de antes ainda tirando esta música do aparelho: espera ele terminar.
  const cleaning = cleanups.get(songId)
  if (cleaning) await untilAborted(cleaning, signal)
  let disk = song !== undefined
  let reuse = new Map<number, number>()
  if (disk) {
    try {
      reuse = await untilAborted(track(beginPartialSong(songId, stems.map((s, k) => ({ id: s.id, name: names[k] })))), signal)
    } catch (e) {
      if (signal.aborted) {
        cleanUpAfterCancel(songId, inFlight, false)
        throw abortError()
      }
      console.error('[Biblioteca] o aparelho não deixou guardar a música; ela desce pra memória', e)
      disk = false
    }
  }
  const bytes = stems.map((_, k) => reuse.get(k) ?? 0)
  let done = reuse.size
  const report = () => {
    if (!signal.aborted) i.onProgress({ bytes: bytes.reduce((a, b) => a + b, 0), done, total })
  }
  report()
  const inMemory = new Map<number, File>()
  const pending = stems.map((_, k) => k).filter((k) => !reuse.has(k))
  // O índice pode ter entrado (o guardar do fim começou): o Cancelar daí em diante tira a música inteira.
  let indexMayExist = false
  try {
    await runQueue(pending, STEM_PARALLEL, async (k, queueSignal) => {
      const blob = await downloadStem(stems[k].file_url, {
        signal: queueSignal,
        onProgress: (n) => { bytes[k] = n; report() },
      })
      // Vai pro aparelho e sai da memória. Se não gravar (ou o disco não responder em 30 s), esta e as
      // que faltam ficam na memória.
      if (!(disk && await putWithin(track(putPartialStem(songId, k, blob)), queueSignal))) {
        disk = false
        inMemory.set(k, new File([blob], names[k], { type: blob.type || 'audio/wav' }))
      }
      done++
      report()
    }, signal)

    if (disk && song) {
      i.onSaving()
      const cover = song.cover_url ? await fetchCover(song.cover_url, signal) : null
      indexMayExist = true
      if (await untilAborted(track(finishPartialSong(songId, song, names, cover)), signal)) {
        // O Cancelar chegou com o índice gravado: o catch tira a música do aparelho.
        if (signal.aborted) throw abortError()
        return { kind: 'device' }
      }
      indexMayExist = false
    }

    // Não ficou no aparelho: abre da memória, com as já gravadas lidas de volta, e o parcial sai.
    const files: File[] = []
    for (let k = 0; k < total; k++) {
      const file = inMemory.get(k) ?? await untilAborted(readPartialStem(songId, k, names[k]), signal)
      if (!file) {
        await untilAborted(track(dropPartialSong(songId)), signal)
        throw new DeviceStorageError(`A faixa ${names[k]} não está mais no aparelho.`)
      }
      files.push(file)
    }
    await untilAborted(track(dropPartialSong(songId)), signal)
    if (signal.aborted) throw abortError()
    return { kind: 'memory', files }
  } catch (e) {
    // O Cancelar da pessoa: volta na hora, e o que ficou no aparelho sai sozinho, depois do disco.
    if (signal.aborted) {
      cleanUpAfterCancel(songId, inFlight, indexMayExist)
      throw abortError()
    }
    throw e
  }
}
