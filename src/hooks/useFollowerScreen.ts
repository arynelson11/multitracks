import { useLayoutEffect } from 'react'
import { setViewportCover } from '../lib/viewportZoom'

/** O fundo das barras da tela da banda (`ps-ink-0`): a barra do navegador fica da mesma cor. */
const BAR_COLOR = '#0b0b0d'

/**
 * A página enquanto a tela da banda está nela: vai até a borda do iPhone (as folgas saem do
 * `env(safe-area-inset-*)`) e a barra do navegador do celular fica escura, no lugar do laranja do
 * app, que iluminava o rosto do músico no palco.
 */
export function useFollowerScreen(): void {
  useLayoutEffect(() => {
    const theme = document.querySelector('meta[name="theme-color"]')
    const before = theme?.getAttribute('content') ?? null
    setViewportCover(true)
    theme?.setAttribute('content', BAR_COLOR)
    return () => {
      setViewportCover(false)
      if (before !== null) theme?.setAttribute('content', before)
    }
  }, [])
}
