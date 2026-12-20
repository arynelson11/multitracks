// O que os desenhos no canvas da mesa têm em comum: a folga de cada lado (pra rolagem não mostrar borda
// vazia entre um quadro e outro), a nitidez da tela e as cores lidas dos tokens.

/** Desenha isto a mais de cada lado do que está à vista. */
export const OVERSCAN = 140

/** Pixels do aparelho por pixel da página: até 3 no celular e tablet em pé, até 2 nos maiores. */
export const pixelRatio = (): number => Math.min(window.innerWidth < 900 ? 3 : 2, window.devicePixelRatio || 1)

const tokens = new Map<string, string>()
/** O valor de um token (`--color-ps-bone`), lido uma vez. */
export function token(name: string): string {
  let v = tokens.get(name)
  if (v === undefined) {
    v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    if (v) tokens.set(name, v)
  }
  return v || (name.startsWith('--font') ? 'monospace' : 'currentColor')
}
