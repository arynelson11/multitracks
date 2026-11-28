// O baixar de uma música da Biblioteca na Nuvem direto pro aparelho (v1.4.27, item 3). Antes as 9
// faixas ficavam na memória até a última descer e só então iam pro aparelho, tudo ou nada: uma falha
// ou uma recarga no meio jogava fora o que já tinha descido. Agora cada faixa vai pra chave dela
// assim que chega (na memória fica só a que está descendo), o IMPORTAR seguinte reaproveita o que já
// está no aparelho, e o índice da música (o que faz ela contar como no aparelho) continua só no fim.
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
 * - O Cancelar da pessoa (`signal`): as faixas parciais saem e a função lança o erro do cancelar;
 *   chegando durante o guardar do fim, a música também sai do aparelho.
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
  let disk = song !== undefined
  let reuse = new Map<number, number>()
  if (disk) {
    try {
      reuse = await beginPartialSong(songId, stems.map((s, k) => ({ id: s.id, name: names[k] })))
    } catch (e) {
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
  try {
    await runQueue(pending, STEM_PARALLEL, async (k, queueSignal) => {
      const blob = await downloadStem(stems[k].file_url, {
        signal: queueSignal,
        onProgress: (n) => { bytes[k] = n; report() },
      })
      // Vai pro aparelho e sai da memória. Se não gravar, esta e as que faltam ficam na memória.
      if (!(disk && await putPartialStem(songId, k, blob))) {
        disk = false
        inMemory.set(k, new File([blob], names[k], { type: blob.type || 'audio/wav' }))
      }
      done++
      report()
    }, signal)

    if (disk && song) {
      i.onSaving()
      const cover = song.cover_url ? await fetchCover(song.cover_url, signal) : null
      if (await finishPartialSong(songId, song, names, cover)) {
        if (signal.aborted) {
          await removeCachedSong(songId)
          throw abortError()
        }
        return { kind: 'device' }
      }
    }

    // Não ficou no aparelho: abre da memória, com as já gravadas lidas de volta, e o parcial sai.
    const files: File[] = []
    for (let k = 0; k < total; k++) {
      const file = inMemory.get(k) ?? await readPartialStem(songId, k, names[k])
      if (!file) {
        await dropPartialSong(songId)
        throw new DeviceStorageError(`A faixa ${names[k]} não está mais no aparelho.`)
      }
      files.push(file)
    }
    await dropPartialSong(songId)
    if (signal.aborted) throw abortError()
    return { kind: 'memory', files }
  } catch (e) {
    if (signal.aborted) {
      await dropPartialSong(songId)
      throw abortError()
    }
    throw e
  }
}
