// A frase do andamento da Biblioteca muda no máximo 4 vezes por segundo, e a última sempre aparece
// (v1.4.27, item 5). Antes ela mudava a cada pedaço que chegava (dezenas de vezes por segundo, com
// 4 faixas descendo) e cada troca refazia a lista inteira da Biblioteca.

/** Entre uma troca e outra, pelo menos isto: no máximo 4 por segundo. */
export const PHRASE_INTERVAL_MS = 250

/**
 * `push(frase)`: a primeira aparece na hora; as que chegam antes de passar o intervalo esperam, e só
 * a mais nova delas aparece quando ele passa (a última sempre aparece). A frase que já está na tela
 * não conta como troca. `cancel()`: a que estava esperando não aparece mais. O intervalo é contado no
 * `performance.now()`, o relógio que não volta: com o `Date.now()`, a frase congelava quando a hora do
 * aparelho era ajustada pra trás (v1.4.27-fix, item 7).
 */
export function createPhraseThrottle(show: (text: string) => void, intervalMs: number = PHRASE_INTERVAL_MS) {
  let shown: string | null = null
  let lastAt = Number.NEGATIVE_INFINITY
  let waiting: { text: string } | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  const display = (text: string) => {
    if (text === shown) return
    shown = text
    lastAt = performance.now()
    show(text)
  }
  const flush = () => {
    timer = null
    const next = waiting
    waiting = null
    if (next) display(next.text)
  }
  return {
    push(text: string): void {
      if (timer === null && text === shown) return
      const now = performance.now()
      if (timer === null && now - lastAt >= intervalMs) {
        display(text)
        return
      }
      waiting = { text }
      if (timer === null) timer = setTimeout(flush, Math.max(0, lastAt + intervalMs - now))
    },
    cancel(): void {
      if (timer !== null) clearTimeout(timer)
      timer = null
      waiting = null
    },
  }
}
