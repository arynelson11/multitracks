// Nomes dos canais que o app gera (Parte 3): o click do motor, o do Separador e a voz guia.
// Uma fonte só pros lugares que precisam reconhecer canal gerado (o motor, a Separação e a ligação dela
// com o Multitracks): a troca atômica tira pelo nome original (`name`, nunca o customName).

/** O click que o motor gera sozinho quando a música não tem click. */
export const GENERATED_CLICK_NAME = 'Click gerado'
/** O click do Separador (Gerar click do BPM). */
export const SEPARATOR_CLICK_NAME = 'Metrônomo'
/** O canal da voz guia (CRIAR A FAIXA DE VOZ GUIA). */
export const VOICE_GUIDE_NAME = 'Voz Guia'
/** Os clicks que o app gera com nome fixo: o novo entra no lugar de qualquer um deles (um por música, P5). */
const APP_CLICK_NAMES: readonly string[] = [GENERATED_CLICK_NAME, SEPARATOR_CLICK_NAME]
/** Clicks que o Metrônomo do app grava ("Click_IA_120bpm", "Click_Classic_120bpm"; MetronomeModal.tsx). */
export const METRONOME_CLICK_NAME = /^Click_[A-Za-z]+_[\d.]+bpm$/
/**
 * Todo click que o app gera, inclusive os do Metrônomo ("Inserir click"): o da Separação entra no
 * lugar de qualquer um deles, nunca dois clicks do app na mesma música (P5, sep-1 M5).
 */
export const isAppClickName = (name: string): boolean => APP_CLICK_NAMES.includes(name) || METRONOME_CLICK_NAME.test(name)
/** Todo canal que o app gera. */
export const APP_GENERATED_NAMES: readonly string[] = [GENERATED_CLICK_NAME, SEPARATOR_CLICK_NAME, VOICE_GUIDE_NAME]
