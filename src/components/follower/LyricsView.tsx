import { useCallback, useEffect, useRef } from 'react'
import type { LrcLine } from '../../lib/holyrics/lyricsTime'
import { cx } from '../ui'

/** A frase acende um pouco antes do tempo dela: o estado chega pela rede a cada 200 ms. */
const LEAD = 0.15

// Grande pra ler com o celular no pedestal: acompanha a largura e a altura da área (a unidade é a do
// contêiner da visão), de 27 px no celular em pé a 52 px no tablet.
const TEXT = 'text-[clamp(27px,min(7.2cqw,11cqh),52px)] leading-[1.25] font-bold break-words'

export interface LyricsViewProps { lines: readonly LrcLine[]; text: string | null; time: number }

/**
 * LETRA: com a letra sincronizada (LRC), a frase de agora em claro, no meio da tela, e o resto rolando
 * sozinho; sem ela, a letra corrida, que a pessoa rola com o dedo. Todas as frases têm o mesmo tamanho:
 * dá pra ler a próxima (um tom abaixo da de agora), e a rolagem não pula quando a frase troca.
 */
export function LyricsView({ lines, text, time }: LyricsViewProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const nowRef = useRef<HTMLParagraphElement>(null)
  const opened = useRef(false)
  let now = -1
  for (let i = 0; i < lines.length && lines[i].time <= time + LEAD; i++) now = i

  const center = useCallback((smooth: boolean) => {
    const box = boxRef.current
    const line = nowRef.current
    if (!box || !line) return
    const top = line.offsetTop - (box.clientHeight - line.offsetHeight) / 2
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    box.scrollTo?.({ top, behavior: smooth && !still ? 'smooth' : 'auto' })
  }, [])
  // Abrir a visão no meio da música vai direto pra frase de agora; depois, desliza de uma pra outra.
  useEffect(() => {
    center(opened.current)
    opened.current = true
  }, [now, center])
  // Girou o celular: a frase de agora volta pro meio. O primeiro aviso do observador (a medida de
  // quando ele começa) não conta: ele cortaria a rolagem no meio.
  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    let height = box.clientHeight
    const resize = new ResizeObserver(() => {
      if (box.clientHeight === height) return
      height = box.clientHeight
      center(false)
    })
    resize.observe(box)
    return () => resize.disconnect()
  }, [center, lines.length])

  if (lines.length === 0) {
    return (
      <div className="h-full overflow-y-auto overscroll-contain px-5 py-6">
        <pre className={cx('mx-auto w-full max-w-4xl text-center font-ps-sans whitespace-pre-wrap text-ps-bone', TEXT)}>{text}</pre>
      </div>
    )
  }
  return (
    // As pontas somem aos poucos: a frase que entra e a que sai não ficam cortadas pela metade.
    <div ref={boxRef} className="relative h-full overflow-y-auto overscroll-contain px-5 mask-[linear-gradient(to_bottom,transparent,black_14%,black_86%,transparent)]">
      <div className="mx-auto flex max-w-4xl flex-col gap-[0.6em] py-[40cqh] text-center">
        {lines.map((line, i) => (
          <p
            key={i}
            ref={i === now ? nowRef : undefined}
            aria-current={i === now ? 'true' : undefined}
            className={cx(TEXT, 'transition-colors duration-300', i === now ? 'text-ps-bone' : i < now ? 'text-ps-dim/60' : i === now + 1 ? 'text-ps-mut' : 'text-ps-dim')}
          >
            {line.text || '♪'}
          </p>
        ))}
      </div>
    </div>
  )
}
