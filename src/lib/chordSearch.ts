// "Procurar a cifra" (v1.4.31): não existe fonte com API aberta e legal de cifra de louvor brasileiro,
// e raspar o Cifra Club é proibido. O app só abre no navegador do sistema a busca do Google no Cifra
// Club pelo título e pelo artista; a pessoa escolhe a versão, o tom, copia e cola. Nada é copiado.
import { splitSongName } from '../components/stage/buildStageView'
import type { Song } from '../types'

const SEARCH = 'https://www.google.com/search?q='

/**
 * A busca da cifra: `<título> <artista> cifra site:cifraclub.com.br`, sem artista só o título. O nome
 * "Artista - Título" da Biblioteca vira título e artista (o mesmo `splitSongName` do palco).
 */
export function chordSearchUrl(song: Pick<Song, 'name' | 'artist'>): string {
  const { title, artist } = splitSongName({ name: song.name, artist: song.artist?.trim() || undefined })
  const words = [title.trim(), artist?.trim()].filter(Boolean).join(' ')
  return SEARCH + encodeURIComponent(`${words} cifra site:cifraclub.com.br`)
}
