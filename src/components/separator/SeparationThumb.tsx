import { useEffect, useRef } from 'react'
import type { SavedStem } from '../../hooks/useSeparationLibrary'
import { orderTracks, trackColor } from '../../lib/separation/tracks'
import { canvasAt, drawThumbs, thumbValues } from '../../lib/separation/waveform'

const HEIGHT = 150
/** Acima de 2x a diferença não se vê num desenho deste tamanho, e cada cartão pesaria o dobro no celular. */
const MAX_RATIO = 2

/**
 * As faixas da separação no cartão: uma tira por faixa, na ordem e na cor da tela dela, com a miniatura
 * da onda em quem já tem (ela é feita na primeira vez que a separação abre). Só ocupa memória perto da
 * tela: a lista de quem separa muito passa de 100 cartões.
 */
export function SeparationThumb({ stems }: { stems: readonly SavedStem[] }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const box = canvas?.parentElement
    if (!canvas || !box) return
    const tracks = orderTracks(stems).map((s) => ({ color: trackColor(s), values: thumbValues(s.thumb) }))
    let near = typeof IntersectionObserver === 'undefined'
    const draw = () => {
      const width = box.clientWidth
      if (!near || width === 0) return
      const g = canvasAt(canvas, width, HEIGHT, Math.min(MAX_RATIO, window.devicePixelRatio || 1))
      if (g) drawThumbs(g, { width, height: HEIGHT, tracks })
    }
    draw()
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(draw)
    resized?.observe(box)
    // Quem rola é a lista, não a janela: é em volta dela que a folga vale.
    const root = canvas.closest('[data-separator-scroll]')
    const seen = near ? null : new IntersectionObserver(([e]) => {
      near = e.isIntersecting
      if (near) draw()
      else canvas.width = 0
    }, { root, rootMargin: '400px' })
    seen?.observe(box)
    return () => { resized?.disconnect(); seen?.disconnect() }
  }, [stems])
  // Fora do fluxo: a largura do desenho nunca segura o cartão quando a janela encolhe.
  return (
    <span aria-hidden="true" className="relative block overflow-hidden bg-ps-ink-0" style={{ height: HEIGHT }}>
      <canvas ref={ref} data-separation-thumb="" className="absolute top-0 left-0 block" />
    </span>
  )
}
