// A música que não terminou de abrir (v1.4.27, item 8). O loadFiles grava o registro provisório
// (com a marca `opening`) antes de decodificar, pra música sobreviver a uma recarga. Mas quando é a
// própria decodificação que mata a aba (falta de memória no celular), a restauração seguinte
// decodificava essa música de novo e a aba morria outra vez. Agora a que ficou com a marca não volta
// sozinha: sai do repertório, as cópias próprias dela saem do aparelho, e o palco diz isso.
import type { SavedSong } from './repertoireSchema'

/** Separa as músicas com a marca de quem não terminou de abrir, sem mexer na ordem das outras. */
export function splitUnfinished(songs: readonly SavedSong[]): { kept: SavedSong[]; unfinished: SavedSong[] } {
  const kept: SavedSong[] = []
  const unfinished: SavedSong[] = []
  for (const s of songs) (s.opening === true ? unfinished : kept).push(s)
  return { kept, unfinished }
}

/**
 * As faixas que são cópia própria do repertório (a chave por faixa dele): as que não apontam pro cache
 * da Biblioteca. As do cache ficam no aparelho, pra música abrir de novo pelo ABRIR.
 */
export function ownChannelIds(song: SavedSong): string[] {
  return song.channels.filter((ch) => !ch.srcId).map((ch) => ch.id)
}

/** A frase do palco (âmbar, sem tela por cima): uma por música que saiu, e o conselho no fim. */
export function unfinishedSongText(names: readonly string[]): string {
  const gone = names.map((name) => `${name} não terminou de abrir e saiu do repertório.`).join(' ')
  return `${gone} Neste aparelho, tente com menos músicas abertas.`
}
