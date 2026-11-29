// Teleprompter: a letra da seção atual em tela cheia, pra quem canta ler de longe (botão LETRA do
// palco). Saiu de dentro do App.tsx na Parte 3 (faixa C) sem mudar o que mostra. Com a letra
// sincronizada da música (2026-11-29), mostra a frase cantada agora, grande, e a próxima menor
// embaixo, pelo tempo da música. Com a cifra (v1.4.31), a escolha "Letra | Cifra", lembrada no
// aparelho: a cifra no tom que o palco toca, em fonte mono e no maior tamanho em que a linha mais
// comprida cabe. Não trata tecla nenhuma: Espaço, setas e Esc continuam com o palco por baixo
// (tocar, pular, cancelar o pulo). Como na casca do palco (Ruling T18-foco), o toque ou o clique nas
// abas e no X não deixa o foco neles: o Espaço e a seta seguintes continuam com o palco; só com o
// foco vindo do Tab a aba fica com as setas e o Espaço dela (Ruling T18-atalho).
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type React from 'react'
import { X } from 'lucide-react'
import { IconButton, ProgressBar, TabPanel, Tabs } from './ui'
import { lrcNow, parseLrc } from '../lib/holyrics/lyricsTime'
import { chordSheetForStage } from '../lib/chordTranspose'
import { keepPointerFocusOff } from './stage/pointerFocus'

export interface TeleprompterProps {
  /** Nome da música aberta (nulo sem música). */
  songName: string | null
  /** A id da música aberta: com outra música, a cifra volta pro começo (revisão da cifra, M2). */
  songId?: string | null
  /** A música tem seções marcadas. */
  hasMarkers: boolean
  /** Seção em que a música está agora (nula antes da primeira). */
  marker: { label: string; color?: string; lyrics?: string } | null
  /** A letra sincronizada da música (LRC); com frase de texto, ela vale no lugar da letra da seção. */
  lyricsSynced?: string | null
  /** A cifra da música como foi colada; com ela, o teleprompter ganha a escolha Letra | Cifra. */
  chords?: string | null
  /** O tom original da música e o TOM do app: a cifra sai no tom que o palco toca. */
  originalKey?: string | null
  pitch?: number
  currentTime: number
  duration: number
  onClose(): void
}

/** Cor da seção sem cor salva: o verde de sempre do teleprompter. */
const DEFAULT_SECTION_COLOR = '#10b981'

const LYRIC_NOW = 'w-full whitespace-pre-wrap break-words text-4xl leading-tight font-black text-ps-bone sm:text-5xl md:text-6xl lg:text-7xl xl:text-8xl'

type TeleprompterView = 'lyrics' | 'chords'
const VIEW_TABS: { value: TeleprompterView; label: string }[] = [{ value: 'lyrics', label: 'Letra' }, { value: 'chords', label: 'Cifra' }]
/** A escolha Letra | Cifra, por aparelho. */
const VIEW_KEY = 'ps-teleprompter-view'

function readView(): TeleprompterView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'chords' ? 'chords' : 'lyrics'
  } catch {
    return 'lyrics'
  }
}

function saveView(view: TeleprompterView): void {
  try {
    localStorage.setItem(VIEW_KEY, view)
  } catch {
    // Sem armazenamento (modo privado, cota): a escolha vale só enquanto o teleprompter está aberto.
  }
}

/** O tamanho da cifra: o menor ainda legível de longe e o maior (a linha curta não vira cartaz). */
const CHORDS_MIN_PX = 18
const CHORDS_MAX_PX = 48

/**
 * A cifra no maior tamanho em que a linha mais comprida cabe na largura da caixa, entre o mínimo e o
 * máximo. A largura do texto mono cresce junto com a fonte, então a conta sai da medida no tamanho de
 * agora; mede de novo quando a cifra muda, quando a caixa muda de LARGURA e quando a fonte carrega. A
 * altura da caixa muda com o próprio tamanho (e com a barra de rolagem de lado), e medir de novo por
 * ela poderia fazer o tamanho ir e voltar; por isso o aviso com a mesma largura não conta. Abaixo do
 * mínimo, a caixa rola de lado (só ela, nunca a página). A caixa não encolhe na coluna (shrink-0): quem
 * rola de cima pra baixo é o painel, que guarda o lugar da barra (revisão da cifra, M1). Cada música
 * monta uma caixa nova (key pela música) e o painel volta pro começo; mudar o tom só troca o texto e
 * mantém a rolagem (M2).
 */
function ChordSheet({ text }: { text: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const preRef = useRef<HTMLPreElement>(null)
  const [fontPx, setFontPx] = useState(CHORDS_MAX_PX)

  // Ao montar (outra música, ou a aba Cifra aberta agora): o painel que rola volta pro começo.
  useLayoutEffect(() => {
    const panel = boxRef.current?.parentElement
    if (panel) panel.scrollTop = 0
  }, [])

  useLayoutEffect(() => {
    const box = boxRef.current
    const pre = preRef.current
    if (!box || !pre) return
    let measuredRoom = -1
    const fit = (force: boolean) => {
      const room = box.clientWidth
      if (!force && room === measuredRoom) return
      measuredRoom = room
      // A largura de agora sai no tamanho de agora (o da própria caixa da cifra).
      const current = parseFloat(pre.style.fontSize) || CHORDS_MAX_PX
      const natural = pre.scrollWidth
      if (room <= 0 || natural <= 0) return
      const next = Math.min(CHORDS_MAX_PX, Math.max(CHORDS_MIN_PX, Math.floor((room * current) / natural)))
      setFontPx((prev) => (prev === next ? prev : next))
    }
    fit(true)
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => fit(false))
    resize?.observe(box)
    let alive = true
    void document.fonts?.ready.then(() => { if (alive) fit(true) })
    return () => {
      alive = false
      resize?.disconnect()
    }
  }, [text])

  return (
    // data-scroll-reach: o que passa da borda chega rolando de lado, dentro da caixa (verificador de layout).
    <div ref={boxRef} data-teleprompter-chords="" data-scroll-reach="" className="my-auto w-full min-w-0 max-w-full shrink-0 overflow-x-auto">
      <pre ref={preRef} className="mx-auto w-max whitespace-pre font-ps-mono leading-relaxed text-ps-bone" style={{ fontSize: `${fontPx}px` }}>
        {text}
      </pre>
    </div>
  )
}

export function Teleprompter({ songName, songId, hasMarkers, marker, lyricsSynced, chords, originalKey, pitch = 0, currentTime, duration, onClose }: TeleprompterProps) {
  const progress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0
  const tabsId = useId()
  const hasChords = !!chords?.trim()
  const [chosen, setChosen] = useState<TeleprompterView>(readView)
  const view: TeleprompterView = hasChords ? chosen : 'lyrics'
  const choose = (next: TeleprompterView) => {
    setChosen(next)
    saveView(next)
  }
  const sheet = useMemo(() => (chords ? chordSheetForStage(chords, originalKey ?? null, pitch) : ''), [chords, originalKey, pitch])
  const color = marker?.color || DEFAULT_SECTION_COLOR
  const lines = useMemo(() => (lyricsSynced ? parseLrc(lyricsSynced) : []), [lyricsSynced])
  const synced = lines.some((l) => l.text.trim()) ? lrcNow(lines, currentTime) : null
  // Cor da seção vem do dado (a cor que a seção tem no palco).
  const badge = marker ? (
    <span
      className="rounded-ps-pill px-4 py-1.5 text-ps-base font-extrabold uppercase tracking-[0.14em]"
      style={{ color, backgroundColor: `${color}20` }}
    >
      {marker.label}
    </span>
  ) : null

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ps-ink-0 font-ps-sans text-ps-bone" onMouseDownCapture={keepPointerFocusOff}>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ps-line px-ps-gutter py-2">
        <h2 className="ps-label">Teleprompter</h2>
        {hasChords && <Tabs id={tabsId} aria-label="Letra ou cifra" tabs={VIEW_TABS} value={view} onChange={choose} />}
        <IconButton tone="ghost" aria-label="Fechar o teleprompter" icon={<X size={22} />} onClick={onClose} />
      </div>

      {/* my-auto no filho centraliza sem passar do começo da rolagem quando a letra não cabe. */}
      <TeleprompterBody tabsId={hasChords ? tabsId : null} view={view}>
        {view === 'chords' ? (
          <ChordSheet key={songId ?? songName ?? ''} text={sheet} />
        ) : synced ? (
          <div data-teleprompter-synced="" className="my-auto flex w-full max-w-5xl flex-col items-center gap-6 text-center lg:gap-8">
            {badge}
            <h1 className={LYRIC_NOW}>{synced.current ?? '…'}</h1>
            {synced.next && (
              <p data-teleprompter-next="" className="w-full whitespace-pre-wrap break-words text-2xl leading-snug font-bold text-ps-mut sm:text-3xl md:text-4xl lg:text-5xl">
                {synced.next}
              </p>
            )}
          </div>
        ) : !hasMarkers ? (
          <p className="my-auto text-center text-ps-lg font-medium text-ps-dim">Nenhuma seção marcada nesta música.</p>
        ) : marker ? (
          <div className="my-auto flex w-full max-w-5xl flex-col items-center gap-6 text-center lg:gap-8">
            {badge}
            <h1 className={LYRIC_NOW}>{marker.lyrics || '…'}</h1>
          </div>
        ) : (
          <p className="my-auto animate-ps-blink text-center text-3xl font-bold text-ps-dim motion-reduce:animate-none">Esperando a próxima seção...</p>
        )}
      </TeleprompterBody>

      <div className="flex shrink-0 flex-col items-center gap-2 px-ps-gutter pb-8 pt-2">
        <ProgressBar label="Posição na música" hideLabel value={progress} className="w-full max-w-md" />
        <p className="text-center text-ps-label font-bold uppercase tracking-[0.14em] text-ps-mut break-words">{songName || 'Nenhuma música aberta'}</p>
      </div>
    </div>
  )
}

const BODY = 'flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-ps-gutter py-8 lg:px-16'
// Na cifra, o lugar da barra de rolagem fica guardado: no Windows, a barra que aparece e some
// mudaria a largura da caixa e, com ela, o tamanho da cifra (que mudaria a altura e a barra de novo).
const BODY_CHORDS = `${BODY} [scrollbar-gutter:stable]`

/** A área que rola: com as abas, é o painel delas; sem cifra, a mesma área de antes. */
function TeleprompterBody({ tabsId, view, children }: { tabsId: string | null; view: TeleprompterView; children: React.ReactNode }) {
  if (tabsId == null) return <div className={BODY}>{children}</div>
  return <TabPanel tabsId={tabsId} value={view} className={view === 'chords' ? BODY_CHORDS : BODY}>{children}</TabPanel>
}
