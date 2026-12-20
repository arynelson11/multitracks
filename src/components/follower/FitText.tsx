import { useLayoutEffect, useRef } from 'react'
import type React from 'react'

export interface FitTextProps extends React.HTMLAttributes<HTMLElement> {
  text: string
  /** Tamanhos em px, do maior pro menor: uma constante do módulo (a lista entra nas dependências da medida). */
  sizes: readonly number[]
  lines?: number
  /** Parte da altura de quem contém o nome que ele pode ocupar (0 a 1). */
  share?: number
}

/**
 * Nome no maior tamanho da lista que cabe na caixa: em até `lines` linhas e sem partir palavra no meio.
 * Não coube nem no menor: fica no menor e quebra em quantas linhas precisar. Nunca corta nem põe
 * reticências (regra do dono). Mede só quando o texto muda, quando a caixa muda de tamanho (girar o
 * celular) e quando a fonte carrega.
 */
export function FitText({ text, sizes, lines = 2, share, ...rest }: FitTextProps) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const box = el?.parentElement
    if (!el || !box) return
    const fit = () => {
      // Com a quebra no meio da palavra ligada, a palavra comprida não passaria da largura: mede sem ela.
      el.style.overflowWrap = 'normal'
      for (const px of sizes) {
        el.style.fontSize = `${px}px`
        const line = parseFloat(getComputedStyle(el).lineHeight) || px * 1.2
        const tall = el.offsetHeight > line * lines + 1 || (share !== undefined && el.offsetHeight > box.clientHeight * share)
        if (!tall && el.scrollWidth <= el.clientWidth + 1) break
      }
      el.style.overflowWrap = 'break-word'
    }
    fit()
    let alive = true
    void document.fonts?.ready.then(() => { if (alive) fit() })
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
    resize?.observe(box)
    return () => {
      alive = false
      resize?.disconnect()
    }
  }, [text, sizes, lines, share])
  return <strong {...rest} ref={ref}>{text}</strong>
}
