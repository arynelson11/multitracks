/**
 * O tempo digitado numa marcação, no formato que a lista guarda ("1:05"), ou nulo se não é um tempo. O
 * teclado de números do celular não tem os dois-pontos: sem eles, os dois últimos números são os
 * segundos ("105" é 1:05), e até dois números são só segundos.
 */
export function cueTimeText(raw: string): string | null {
  const text = raw.trim()
  if (/^\d{1,3}:\d{1,2}([.,]\d+)?$/.test(text)) return text
  if (/^\d{1,2}([.,]\d+)?$/.test(text)) return `0:${text}`
  if (/^\d{3,4}$/.test(text)) return `${text.slice(0, -2)}:${text.slice(-2)}`
  return null
}
