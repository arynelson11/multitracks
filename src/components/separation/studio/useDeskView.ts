// A vista da mesa: o zoom, a altura das faixas e a rolagem. As contas são as de `timeline.ts`; aqui fica
// quem mede a área, segura o ponto certo no lugar quando o zoom ou a largura mudam e vira a página pra
// acompanhar a agulha.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  autoLaneHeight, followScroll, laneHeightFromZoom, laneZoomOf, pxPerSecond, scrollForAnchor, timelineWidth, zoomOfPxPerSecond,
} from '../../../lib/separation/timeline'

/** Celular em pé: menos que isso de largura (o `compact` do index.css). */
const PHONE_WIDTH = 640
/** Altura mínima da faixa: no celular em pé o cabeçalho tem três linhas. */
const LANE_FLOOR = 60
const LANE_FLOOR_PHONE = 104
/** No celular a música inteira vira um risco: abre com uns 14 s na tela. */
const PHONE_PPS = 20
/** Diferença de rolagem que é da pessoa, e não arredondamento do navegador. */
const HAND_PX = 2
/** No celular em pé não há o botão SEGUIR: depois de rolar com o dedo, a tela espera isto e volta pra agulha. */
const HAND_PAUSE_MS = 3000

export interface DeskView {
  /** Largura e altura à vista da linha do tempo (sem o cabeçalho, a régua e as seções). */
  width: number
  height: number
  phone: boolean
  /** De 0 (a música inteira) a 1. */
  zoom: number
  /** Pixels por segundo e a largura da linha do tempo inteira. */
  pps: number
  sheet: number
  /** Altura de cada faixa e onde ela cai na lente. */
  lane: number
  laneZoom: number
  follow: boolean
  /** Zoom segurando o que está em `x` (px a partir do cabeçalho; sem ele, a agulha). */
  zoomTo(zoom: number, x?: number): void
  zoomBy(step: number, x?: number): void
  /** Zoom pela escala, pra pinça. */
  scaleTo(pps: number, x: number): void
  setLaneZoom(k: number): void
  fit(): void
  toggleFollow(): void
  /** Durante um arrasto a tela não vira. */
  hold(on: boolean): void
  /** Traz pra tela um tempo ou uma faixa que está fora. */
  reveal(t: number): void
  revealLane(index: number): void
  /** O tempo da música embaixo do ponteiro. */
  timeAt(clientX: number): number
  /** A cada quadro: vira a página se a agulha saiu, e devolve a rolagem. */
  turn(t: number, playing: boolean): number
  onScroll(): void
}

export interface DeskViewInput {
  duration: number
  lanes: number
  now(): number
  playing(): boolean
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const scrollX = (el: HTMLElement, left: number): void => { if (el.scrollLeft !== left) el.scrollLeft = left }
const scrollY = (el: HTMLElement, top: number): void => { if (el.scrollTop !== top) el.scrollTop = top }

/** A vista, a área que rola e o canto (dele saem a largura do cabeçalho e a altura da régua com as seções). */
export interface DeskViewRefs { view: DeskView; scroller: RefObject<HTMLDivElement | null>; corner: RefObject<HTMLDivElement | null> }

export function useDeskView({ duration, lanes, now, playing }: DeskViewInput): DeskViewRefs {
  const scroller = useRef<HTMLDivElement>(null)
  const corner = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0, head: 0, phone: false })
  /** Nulo: ninguém mexeu, vale o jeito de abrir. */
  const [chosen, setChosen] = useState<number | null>(null)
  const [laneChosen, setLaneChosen] = useState<number | null>(null)
  const [follow, setFollow] = useState(true)

  const { width, height, head, phone } = box
  const zoom = chosen ?? (phone && duration > 0 ? zoomOfPxPerSecond(PHONE_PPS, width, duration) : 0)
  const pps = pxPerSecond(zoom, width, duration)
  const sheet = timelineWidth(width, duration, pps)
  const floor = phone ? LANE_FLOOR_PHONE : LANE_FLOOR
  const lane = laneChosen === null ? autoLaneHeight(height, lanes, floor) : laneHeightFromZoom(laneChosen, floor)

  const live = useRef({ now, playing, width, height, head, zoom, pps, lane, duration, follow, phone })
  useLayoutEffect(() => { live.current = { now, playing, width, height, head, zoom, pps, lane, duration, follow, phone } })
  /** A escala e a rolagem que estão na tela agora. */
  const shown = useRef({ pps: 0, left: 0 })
  const anchor = useRef<{ t: number; x: number } | null>(null)
  const holding = useRef(false)
  const handUntil = useRef(0)

  const put = useCallback((left: number) => {
    const el = scroller.current
    if (!el) return
    scrollX(el, left)
    shown.current.left = el.scrollLeft
  }, [])

  useLayoutEffect(() => {
    const area = scroller.current
    const side = corner.current
    if (!area || !side) return
    const measure = () => {
      const next = { width: Math.max(0, area.clientWidth - side.offsetWidth), height: Math.max(0, area.clientHeight - side.offsetHeight), head: side.offsetWidth, phone: window.innerWidth < PHONE_WIDTH }
      setBox((b) => (b.width === next.width && b.height === next.height && b.head === next.head && b.phone === next.phone ? b : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(area)
    ro.observe(side)
    return () => ro.disconnect()
  }, [])

  // A escala ou a largura mudou: a rolagem segura o ponto pedido; sem pedido, a agulha, e com ela fora
  // da tela, o que estava na borda.
  useLayoutEffect(() => {
    const was = shown.current
    let a = anchor.current
    anchor.current = null
    if (!a && was.pps > 0) {
      const t = live.current.now()
      const x = t * was.pps - was.left
      a = x >= 0 && x <= width ? { t, x } : { t: was.left / was.pps, x: 0 }
    }
    put(zoom > 0 && a ? scrollForAnchor(a.t, a.x, pps, width) : 0)
    shown.current.pps = pps
  }, [zoom, pps, width, sheet, put])

  const zoomTo = useCallback((z: number, x?: number) => {
    const v = live.current
    const { left } = shown.current
    const at = clamp(x ?? v.now() * v.pps - left, 0, v.width)
    anchor.current = { t: (left + at) / v.pps, x: at }
    v.zoom = clamp(z, 0, 1)
    setChosen(v.zoom)
  }, [])
  const zoomBy = useCallback((step: number, x?: number) => zoomTo(live.current.zoom + step, x), [zoomTo])
  const scaleTo = useCallback((to: number, x: number) => {
    const v = live.current
    zoomTo(zoomOfPxPerSecond(to, v.width, v.duration), x)
  }, [zoomTo])
  const fit = useCallback(() => { setChosen(0); setLaneChosen(null) }, [])
  const toggleFollow = useCallback(() => setFollow((f) => !f), [])
  const hold = useCallback((on: boolean) => { holding.current = on }, [])
  const bring = useCallback((t: number) => {
    const v = live.current
    const to = followScroll(t * v.pps, shown.current.left, v.width)
    if (to !== null && v.zoom > 0) put(to)
  }, [put])
  const revealLane = useCallback((index: number) => {
    const el = scroller.current
    if (!el) return
    const v = live.current
    const top = index * v.lane
    scrollY(el, clamp(el.scrollTop, top + v.lane - v.height, top))
  }, [])
  const timeAt = useCallback((clientX: number) => {
    const el = scroller.current
    const v = live.current
    if (!el) return 0
    return clamp((clientX - el.getBoundingClientRect().left - v.head + el.scrollLeft) / v.pps, 0, v.duration)
  }, [])
  const turn = useCallback((t: number, isPlaying: boolean) => {
    if (isPlaying && live.current.follow && !holding.current && performance.now() >= handUntil.current) bring(t)
    return scroller.current?.scrollLeft ?? 0
  }, [bring])
  const onScroll = useCallback(() => {
    const el = scroller.current
    if (!el) return
    const byHand = Math.abs(el.scrollLeft - shown.current.left) > HAND_PX
    shown.current.left = el.scrollLeft
    if (!byHand || !live.current.playing()) return
    if (live.current.phone) handUntil.current = performance.now() + HAND_PAUSE_MS
    else setFollow(false)
  }, [])

  const view: DeskView = {
    width, height, phone, zoom, pps, sheet, lane, laneZoom: laneChosen ?? laneZoomOf(lane, floor), follow,
    zoomTo, zoomBy, scaleTo, setLaneZoom: setLaneChosen, fit, toggleFollow, hold, reveal: bring, revealLane, timeAt, turn, onScroll,
  }
  return { view, scroller, corner }
}

/** Zoom por volta da roda e o teto dela: a pinça do trackpad vem em passos miúdos, a roda do mouse, em saltos. */
const WHEEL_ZOOM = 0.006
const WHEEL_MAX = 15

/** Roda com Ctrl ou Cmd (a pinça do trackpad chega assim) e a pinça dos dedos, no ponto em que elas estão. */
export function useZoomGestures(scroller: RefObject<HTMLDivElement | null>, view: Pick<DeskView, 'zoomBy' | 'scaleTo' | 'pps'>): void {
  const live = useRef(view)
  useLayoutEffect(() => { live.current = view })
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const offset = (clientX: number) => clientX - el.getBoundingClientRect().left - (el.querySelector<HTMLElement>('[data-corner]')?.offsetWidth ?? 0)
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      live.current.zoomBy(-clamp(e.deltaY, -WHEEL_MAX, WHEEL_MAX) * WHEEL_ZOOM, offset(e.clientX))
    }
    let pinch: { gap: number; pps: number } | null = null
    const gapOf = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const start = (e: TouchEvent) => { pinch = e.touches.length === 2 ? { gap: Math.max(1, gapOf(e.touches)), pps: live.current.pps } : null }
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return
      e.preventDefault()
      live.current.scaleTo((pinch.pps * gapOf(e.touches)) / pinch.gap, offset((e.touches[0].clientX + e.touches[1].clientX) / 2))
    }
    const end = () => { pinch = null }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', end)
    }
  }, [scroller])
}
