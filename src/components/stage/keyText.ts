// Textos do TOM no palco: o quanto ele mudou do original.

/** Sinal de menos tipográfico (U+2212), como no v5. */
export const MINUS = '\u2212'

/** "+2" ou "−1" (sinal de menos); vazio no tom original. */
export const shiftText = (s: number): string => (s > 0 ? `+${s}` : s < 0 ? `${MINUS}${-s}` : '')
