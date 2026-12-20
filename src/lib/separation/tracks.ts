// O nome, a cor, o desenho e a ordem de cada faixa na tela da Separação (plano de 2026-12-20), e a cor
// de cada seção. A regra de quem é quem é a do palco (channelNames.ts); aqui fica só o que a tela
// mostra. O nome gravado na separação não muda: as antigas ("Vocais", "Piano/TeCL", "Outros/Fx")
// aparecem com o nome novo, e o palco continua recebendo o que foi gravado.
import { channelFamily, cleanChannelName, FAMILY_COLOR, sortChannelsByDefault, type ChannelFamily } from '../channelNames'
import { colorForSection } from '../sectionTypes'

type Track = { id: string; name: string }

/** Os canais que o app gera na separação: o click e a voz guia. */
export const CLICK_ID = 'metronome'
export const GUIDE_ID = 'voiceguide'
export const isGenerated = (t: { id: string }): boolean => t.id === CLICK_ID || t.id === GUIDE_ID

/** O nome de cada faixa que a separação entrega (o id é o do motor de separação). */
const NAMES: Readonly<Record<string, string>> = {
  vocals: 'Voz', drums: 'Bateria', bass: 'Baixo', guitar: 'Guitarra', piano: 'Piano', other: 'Outros', no_vocals: 'Instrumental',
}
const family = (t: Track): ChannelFamily => channelFamily({ id: t.id, name: t.name })

/** O nome com que uma separação nova grava a faixa; motor novo com uma faixa desconhecida usa o id dela. */
export const separatedName = (id: string): string => NAMES[id] ?? cleanChannelName(id)

/** O nome na tela. */
export function trackLabel(t: Track): string {
  if (t.id === CLICK_ID) return 'Click'
  if (t.id === GUIDE_ID) return 'Voz guia'
  return NAMES[t.id] ?? (t.name.trim() || separatedName(t.id))
}

/**
 * "Outros" e "Instrumental" não são de família nenhuma, e a cor de quem não é reconhecido (cinza) é a de
 * faixa calada: ficam com o rosa que "Outros" já tinha no Separador.
 */
const NO_FAMILY_COLOR = '#ec4899'

/** A cor da faixa: a da família, a mesma do palco. */
export function trackColor(t: Track): string {
  const f = family(t)
  return f === 'desconhecido' ? NO_FAMILY_COLOR : FAMILY_COLOR[f]
}

export type TrackKind = 'click' | 'guia' | 'bateria' | 'baixo' | 'guitarra' | 'piano' | 'voz' | 'outros'
const KIND: Partial<Record<ChannelFamily, TrackKind>> = {
  click: 'click', guia: 'guia', bateria: 'bateria', percussao: 'bateria', baixo: 'baixo', synthBass: 'baixo', violao: 'guitarra', guitarra: 'guitarra',
  teclado: 'piano', piano: 'piano', pad: 'piano', vocal: 'voz', backing: 'voz',
}
/** Qual desenho de instrumento. */
export const trackKind = (t: Track): TrackKind => KIND[family(t)] ?? 'outros'

/** Ordem na tela: Click, Voz guia e depois a do palco. */
export const orderTracks = <T extends Track>(list: readonly T[]): T[] => sortChannelsByDefault(list)

/** Ordem de carregar: as da música primeiro (a bateria, que dá a grade, na frente); click e voz guia no fim. */
export function loadOrder<T extends Track>(list: readonly T[]): T[] {
  const sorted = orderTracks(list)
  return [...sorted.filter((t) => !isGenerated(t)), ...sorted.filter(isGenerated)]
}

/** A cor de uma seção pelo nome: "Pré-Refrão 2" é da cor do Pré, "Pós-Refrão" da do Refrão. O resto, a da Intro. */
export function sectionColor(label: string): string {
  const n = label.normalize('NFC').toLowerCase()
  const type = /^verso/.test(n) ? 'Verso'
    : /^pr[ée]/.test(n) ? 'Pré'
      : /refr/.test(n) ? 'Refrão'
        : /^(ponte|break)/.test(n) ? 'Ponte'
          : /^(final|outro|tag)/.test(n) ? 'Final' : 'Intro'
  return colorForSection(type)
}
