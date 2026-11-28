// A frase do andamento da Biblioteca muda no máximo 4 vezes por segundo, e a última sempre aparece
// (v1.4.27, item 5): antes ela mudava a cada pedaço que chegava e refazia a lista inteira.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PHRASE_INTERVAL_MS, createPhraseThrottle } from './phraseThrottle'

afterEach(() => { vi.useRealTimers() })

// Os relógios falsos de sempre e o performance.now(), que o limitador usa (v1.4.27-fix, item 7).
const FAKE = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] as const

function watch() {
  vi.useFakeTimers({ toFake: [...FAKE] })
  const shown: { at: number; text: string }[] = []
  const t = createPhraseThrottle((text) => shown.push({ at: performance.now(), text }))
  return { t, shown }
}

describe('a frase do andamento (item 5)', () => {
  it('no máximo 4 trocas por segundo, mesmo com um pedaço a cada 10 ms', async () => {
    expect(PHRASE_INTERVAL_MS).toBe(250)
    const { t, shown } = watch()
    const start = performance.now()
    for (let i = 0; i < 100; i++) {
      t.push(`Baixando ${i}`)
      await vi.advanceTimersByTimeAsync(10)
    }
    await vi.advanceTimersByTimeAsync(1_000)
    const firstSecond = shown.filter((s) => s.at - start < 1_000)
    expect(firstSecond.length).toBeLessThanOrEqual(4)
    for (let i = 1; i < shown.length; i++) expect(shown[i].at - shown[i - 1].at).toBeGreaterThanOrEqual(PHRASE_INTERVAL_MS)
    // A última sempre aparece.
    expect(shown.at(-1)?.text).toBe('Baixando 99')
  })

  it('a primeira aparece na hora; a última de uma rajada aparece no fim da janela', async () => {
    const { t, shown } = watch()
    t.push('Buscando')
    expect(shown.map((s) => s.text)).toEqual(['Buscando'])
    t.push('Baixando 1')
    t.push('Baixando 2')
    t.push('Guardando')
    expect(shown).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(PHRASE_INTERVAL_MS)
    expect(shown.map((s) => s.text)).toEqual(['Buscando', 'Guardando'])
    await vi.advanceTimersByTimeAsync(5_000)
    expect(shown).toHaveLength(2)
  })

  it('a mesma frase de novo não conta como troca', async () => {
    const { t, shown } = watch()
    t.push('A')
    t.push('B')
    t.push('A')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(shown.map((s) => s.text)).toEqual(['A'])
  })

  // v1.4.27-fix, item 7 (revisão do baixar, M3): com o Date.now() a frase congelava quando o relógio
  // do aparelho voltava (o ajuste da hora): a próxima troca ficava pra depois da hora "voltar ao lugar".
  it('o relógio do aparelho voltando 60 s não congela a frase', async () => {
    const { t, shown } = watch()
    t.push('Baixando 1')
    vi.setSystemTime(Date.now() - 60_000)
    t.push('Baixando 2')
    await vi.advanceTimersByTimeAsync(PHRASE_INTERVAL_MS)
    expect(shown.map((x) => x.text)).toEqual(['Baixando 1', 'Baixando 2'])
    vi.setSystemTime(Date.now() - 60_000)
    await vi.advanceTimersByTimeAsync(PHRASE_INTERVAL_MS)
    t.push('Guardando')
    expect(shown.at(-1)?.text).toBe('Guardando')
  })

  it('depois de cancelar, a que estava esperando não aparece', async () => {
    const { t, shown } = watch()
    t.push('A')
    t.push('B')
    t.cancel()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(shown.map((s) => s.text)).toEqual(['A'])
  })
})
