// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { setZoomLocked, VIEWPORT_FREE, VIEWPORT_LOCKED } from './viewportZoom'
import { useFreeZoom } from '../hooks/useFreeZoom'
import { INITIAL_STATE } from '../hooks/useLiveSync'
import { FollowerView } from '../components/FollowerView'
import { LandingPage } from '../components/LandingPage'

const viewport = () => document.querySelector('meta[name="viewport"]')?.getAttribute('content')
const themeColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content')

beforeEach(() => {
  document.head.innerHTML = `<meta name="viewport" content="${VIEWPORT_FREE}" /><meta name="theme-color" content="#FF6B35" />`
})
afterEach(cleanup)

describe('zoom do viewport', () => {
  it('o app trava o zoom como antes (o iPhone não dá zoom sozinho ao tocar num campo)', () => {
    setZoomLocked(true)
    expect(viewport()).toBe(VIEWPORT_LOCKED)
  })

  it('a página pública libera o zoom e devolve a trava ao sair', () => {
    setZoomLocked(true)
    function Publica() { useFreeZoom(); return null }
    const { unmount } = render(<Publica />)
    expect(viewport()).toBe(VIEWPORT_FREE)
    unmount()
    expect(viewport()).toBe(VIEWPORT_LOCKED)
  })

  it('a landing libera o zoom', () => {
    setZoomLocked(true)
    render(<LandingPage onEnter={() => {}} />)
    expect(viewport()).toBe(VIEWPORT_FREE)
  })

  // Celular da banda (2026-12-20): sem o viewport-fit=cover o iPhone não informa a área segura
  // (env(safe-area-inset-*) vale 0) e, deitado, recorta as barras nas laterais.
  it('a tela da banda vai até a borda do iPhone, com o zoom travado e a barra do navegador escura, e devolve ao sair', () => {
    setZoomLocked(true)
    const { unmount } = render(<FollowerView state={INITIAL_STATE} isConnected={false} sendCommand={() => {}} />)
    expect(viewport()).toBe(`${VIEWPORT_LOCKED}, viewport-fit=cover`)
    expect(themeColor()).toBe('#0b0b0d')
    unmount()
    expect(viewport()).toBe(VIEWPORT_LOCKED)
    expect(themeColor()).toBe('#FF6B35')
  })
})
