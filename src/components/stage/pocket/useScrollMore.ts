import { useCallback, useRef } from 'react'

/** Sobra que ainda conta como fim da rolagem (arredondamento de meio pixel). */
const END_PX = 4

/**
 * Marca `data-more` no elemento que rola enquanto há conteúdo embaixo do que se vê, pra tela mostrar que continua.
 * Mede ao montar, ao rolar e quando a caixa ou o conteúdo muda de altura.
 */
export function useScrollMore<T extends HTMLElement>(): (el: T | null) => void {
  const stop = useRef<(() => void) | null>(null)
  return useCallback((el: T | null) => {
    stop.current?.()
    stop.current = null
    if (!el) return
    const mark = () => { el.dataset.more = String(el.scrollHeight - el.clientHeight - el.scrollTop > END_PX) }
    mark()
    el.addEventListener('scroll', mark, { passive: true })
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mark)
    resize?.observe(el)
    if (el.firstElementChild) resize?.observe(el.firstElementChild)
    stop.current = () => {
      el.removeEventListener('scroll', mark)
      resize?.disconnect()
    }
  }, [])
}
