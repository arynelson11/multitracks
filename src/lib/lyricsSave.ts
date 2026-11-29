// Gravar a letra e a cifra do editor (manutenção 2026-11-27): sempre na música da id que o editor
// guardou ao abrir, mesmo que a música ativa tenha mudado no meio (o operador trocou, o AUTO passou
// pra próxima, a banda escolheu pelo celular). O caminho é o de antes: o aparelho primeiro e a nuvem
// só pela id que o download gravou (sourceId), nunca pelo nome. Se a música saiu do repertório,
// nada é gravado e o editor avisa. Desde a v1.4.31, o aparelho é o repertório, o índice do cache
// offline e a lista da Biblioteca (a guardada e a da memória): os três lugares de onde a música
// volta com a letra quando é tirada do repertório e aberta de novo pela Biblioteca.
import { cloudSongOf } from './cloudMatch'
import type { Song } from '../types'

export type LyricsData = { lyrics: string | null; lyricsSynced: string | null; chords: string | null }

/**
 * O que o editor precisa da música (revisão das telas, M6): a id, o nome e o artista e a duração da
 * busca, os três textos e o tom original (o tom em que a cifra está quando ela não tem a linha "Tom:",
 * v1.4.31). Nunca a música inteira, que segura os canais (o áudio decodificado, os nós do som e os
 * arquivos) enquanto o editor está aberto.
 */
export type LyricsSong = Pick<Song, 'id' | 'name' | 'artist' | 'duration' | 'lyrics' | 'lyricsSynced' | 'chords' | 'originalKey'>

export function lyricsSongOf(song: LyricsSong): LyricsSong {
  return { id: song.id, name: song.name, artist: song.artist, duration: song.duration, lyrics: song.lyrics, lyricsSynced: song.lyricsSynced, chords: song.chords, originalKey: song.originalKey }
}

/** true: na nuvem e no aparelho; false: só no aparelho; 'missing': a música saiu do repertório, nada gravado. */
export type LyricsSaveResult = boolean | 'missing'

export interface LyricsSaveDeps {
  playlist: readonly { id: string; sourceId?: string }[]
  setLocal: (songId: string, data: LyricsData) => void
  fetchCloudSongs: () => Promise<readonly { id: string }[]>
  updateSong: (cloudId: string, updates: { lyrics: string | null; lyrics_synced: string | null; chords: string | null }) => Promise<boolean>
  /** O índice do cache offline e a lista da Biblioteca, pela id da nuvem (o `updateCachedSongLyrics`). */
  updateCachedSong: (cloudId: string, patch: { lyrics: string | null; lyrics_synced: string | null; chords: string | null }) => Promise<void>
}

/**
 * O Salvar da letra fica desligado, e a guarda do clique barra, pela mesma regra (re-revisão das
 * telas): salvando, com a música fora do repertório ou depois de o App dizer que ela saiu na hora de
 * gravar ('missing').
 */
export function lyricsSaveBlocked(s: { songInPlaylist: boolean; missingOnSave: boolean; saving: boolean }): boolean {
  return s.saving || !s.songInPlaylist || s.missingOnSave
}

export async function saveSongLyrics(songId: string, data: LyricsData, deps: LyricsSaveDeps): Promise<LyricsSaveResult> {
  const song = deps.playlist.find((s) => s.id === songId)
  if (!song) return 'missing'
  // Estado local (reflete no follower e persiste no IndexedDB).
  deps.setLocal(song.id, data)
  // Nuvem: só a música com a id que o download gravou (sourceId). Sem ela, fica só no aparelho.
  if (!song.sourceId) return false
  const columns = { lyrics: data.lyrics, lyrics_synced: data.lyricsSynced, chords: data.chords }
  // O cache offline e a lista da Biblioteca, com ou sem a nuvem: a música da Biblioteca aberta de novo
  // (também sem internet) volta com o que se salvou.
  try {
    await deps.updateCachedSong(song.sourceId, columns)
  } catch (e) {
    console.error('Falha ao salvar letra/cifra no cache do aparelho:', e)
  }
  try {
    const match = cloudSongOf(await deps.fetchCloudSongs(), song)
    if (match) return await deps.updateSong(match.id, columns)
  } catch (e) {
    console.error('Falha ao salvar letra/cifra na nuvem:', e)
  }
  return false
}
