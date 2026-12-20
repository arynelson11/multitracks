// Nenhum texto cortado na mesa: `useFit` encolhe aos poucos o nome que não cabe, e `textWidth` diz se o
// nome de uma seção cabe no bloco dela no zoom de agora.
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'

let pen: CanvasRenderingContext2D | null = null
const widths = new Map<string, number>()

/** Largura do texto em px, na fonte escrita como no CSS ("700 11.5px Inter"). */
export function textWidth(text: string, font: string): number {
  const key = `${font}|${text}`
  const known = widths.get(key)
  if (known !== undefined) return known
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return Math.round(text.length * (parseFloat(/([\d.]+)px/.exec(font)?.[1] ?? '12')) * 0.62)
  pen.font = font
  const width = pen.measureText(text).width
  widths.set(key, width)
  return width
}

/** As medidas feitas antes de a fonte chegar não valem. */
export function forgetTextWidths(): void {
  widths.clear()
  pen = null
}

/** Verdadeiro quando as fontes do app já chegaram (o canvas e as medidas são refeitos nessa hora). */
export function useFontsReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let alive = true
    void document.fonts?.ready.then(() => {
      if (!alive) return
      forgetTextWidths()
      setReady(true)
    })
    return () => { alive = false }
  }, [])
  return ready
}

/**
 * Põe em `root` o primeiro `data-fit` (de 0 a `last`) em que todo `[data-fit-text]` cabe inteiro na caixa
 * dele. As classes leem o `data-fit`. Mede de novo quando o texto (`key`) ou o tamanho de `root` muda.
 */
export function useFit(root: RefObject<HTMLElement | null>, last: number, key: string): void {
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const fits = () => [...el.querySelectorAll('[data-fit-text]')].every((t) => t.scrollWidth <= t.clientWidth + 1 && t.scrollHeight <= t.clientHeight + 1)
    const run = () => {
      for (let i = 0; i <= last; i++) {
        el.setAttribute('data-fit', String(i))
        if (fits()) return
      }
    }
    run()
    let alive = true
    void document.fonts?.ready.then(() => { if (alive) run() })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run)
    ro?.observe(el)
    return () => { alive = false; ro?.disconnect() }
  }, [root, last, key])
}
