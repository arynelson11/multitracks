// O quadro da mesa: um laço de animação só pra tudo que mexe (agulha, visor, luzes, níveis e ondas).
// Cada peça registra quem desenha e escreve direto no DOM, sem estado do React.
import { useEffect, useLayoutEffect, useRef } from 'react'

/** O instante do quadro: o ponto da música que está sendo ouvido e a rolagem de lado da linha do tempo. */
export interface DeskTick { t: number; playing: boolean; left: number }
export type Painter = (k: DeskTick) => void

export class DeskFrame {
  private readonly painters = new Set<Painter>()
  /** O último quadro, pra quem acabou de renderizar não esperar o próximo. */
  last: DeskTick = { t: 0, playing: false, left: 0 }

  add(p: Painter): () => void {
    this.painters.add(p)
    return () => { this.painters.delete(p) }
  }
  run(k: DeskTick): void {
    this.last = k
    for (const p of this.painters) p(k)
  }
}

/** Registra quem desenha: logo depois de cada renderização e depois a cada quadro. */
export function usePainter(frame: DeskFrame, paint: Painter): void {
  const latest = useRef(paint)
  useLayoutEffect(() => {
    latest.current = paint
    paint(frame.last)
  })
  useEffect(() => frame.add((k) => latest.current(k)), [frame])
}
