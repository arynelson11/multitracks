// Textos e cores do celular da banda. Puro: sem React.
import { transposeKeyName } from '../../lib/keyNames'
import type { FollowerState } from '../../hooks/useLiveSync'
import { splitSongName } from '../stage/buildStageView'

/** Cor de uma seção que chegou sem cor: o neutro. Nunca o laranja, que quer dizer ligado. */
export const NEUTRAL_COLOR = '#E8E8EC'

/** Sinal de menos tipográfico (U+2212), como no TOM do palco. */
const MINUS = '\u2212'

/** "m:ss" sem arredondar pra cima; negativo ou inválido é "0:00". */
export function clockText(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Título e artista como o palco mostra ("Artista - Título" da Biblioteca e da separação). */
export function songLabel(name: string): { title: string; artist?: string } {
  const { title, artist } = splitSongName({ name })
  // Nome só com o separador ("Artista - "): fica o nome inteiro, nunca uma linha vazia.
  return title.trim() ? { title, artist } : { title: name }
}

/**
 * O tom que o palco toca (o original mais o TOM) e o quanto ele mudou ("+2", "−1", vazio no original).
 * Sem tom original reconhecido, `key` é nulo: quem mostra usa o `shift` ou "?".
 */
export function playedKey(originalKey: string | null, pitch: number): { key: string | null; shift: string } {
  const semitones = Number.isFinite(pitch) ? Math.round(pitch) : 0
  const shift = semitones > 0 ? `+${semitones}` : semitones < 0 ? `${MINUS}${-semitones}` : ''
  return { key: transposeKeyName(originalKey, semitones), shift }
}

/**
 * A cor da seção pelo nome na lista `sections` do host (a do tipo, a mesma da botoeira do palco); fora
 * da lista, a cor que veio com ela; sem nenhuma, o neutro.
 */
export function sectionColor(sections: readonly { label: string; color: string }[], label: string | null, color?: string): string {
  return sections.find((s) => s.label === label)?.color || color || NEUTRAL_COLOR
}

/** A seção que toca agora está no loop sem fim: não é pulo armado, aparece só no selo AGORA (como na botoeira). */
export function loopsNow(state: Pick<FollowerState, 'activeLoop' | 'currentMarker' | 'sections'>): boolean {
  const loop = state.activeLoop
  return loop?.remaining === 'infinite' && !!state.currentMarker && state.sections[loop.index]?.label === state.currentMarker.label
}
