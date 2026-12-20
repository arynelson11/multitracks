import { useEffect, useMemo, useRef, useState } from 'react'
import { useSeparationSession, type SeparationSession } from '../../../hooks/useSeparationSession'
import { sectionSpans } from '../../../lib/separation/timeline'
import { CLICK_ID, GUIDE_ID } from '../../../lib/separation/tracks'
import { keepPointerFocusOff } from '../../stage/pointerFocus'
import { useFrame } from '../../stage/useFrame'
import { Toast, type NoticeTone } from '../../ui'
import type { BlockedFeature, SeparationStudioProps, StudioTool } from './contracts'
import { DeskFrame } from './deskFrame'
import { useDeskKeys, type DeskKeyAction } from './deskKeys'
import { useFontsReady } from './fit'
import { KeyPicker } from './KeyPicker'
import { LensRow } from './LensRow'
import { Master } from './Master'
import { MobileNav } from './MobileNav'
import { SendDialog } from './SendDialog'
import { StudioBar } from './StudioBar'
import { DESK_COPY, DESK_KEYS } from './studioCopy'
import { ToolPanel } from './ToolPanel'
import { TrackArea } from './TrackArea'
import { useDeskTransport } from './useDeskTransport'
import { useDeskView, useZoomGestures } from './useDeskView'
import { useStable } from './useStable'

/** A tela da Separação: a música separada aberta, com cada instrumento na faixa dele. */
export function SeparationStudio(p: SeparationStudioProps) {
  const session = useSeparationSession(p.source, { userId: p.userId, isAdmin: p.isAdmin, autoDetect: p.plan.bpmDetection, saveSeparation: p.saveSeparation })
  return <Desk {...p} session={session} />
}

// As medidas da área das faixas: o cabeçalho, a régua, a linha das seções e a das dinâmicas, por tamanho de tela.
const ROOT =
  'flex h-dvh w-full min-w-0 flex-col overflow-hidden bg-ps-ink font-ps-sans text-ps-base text-ps-bone select-none ' +
  '[--dyn:30px] [--head:276px] [--ruler:38px] [--sections:32px] max-[1220px]:[--head:250px] max-[900px]:[--head:236px] compact:[--head:140px] compact:[--ruler:32px] short:[--dyn:26px] short:[--ruler:32px] short:[--sections:26px]'
// O painel das ferramentas: ao lado no computador, por cima das faixas abaixo de 900 px, e no celular em
// pé subindo de baixo, até a linha das seções (o MASTER e o transporte continuam à mão). A peça de dentro estica pra encher o lugar.
const SLOT =
  'grid w-[348px] shrink-0 overflow-hidden border-l border-ps-ink-0 bg-ps-raised transition-[opacity,translate] duration-200 starting:translate-x-3.5 starting:opacity-0 motion-reduce:transition-none ' +
  'max-[900px]:absolute max-[900px]:inset-y-0 max-[900px]:right-0 max-[900px]:z-10 max-[900px]:w-[min(360px,88%)] max-[900px]:shadow-ps-pop ' +
  'compact:inset-x-0 compact:top-auto compact:h-[max(calc(100%-64px),min(100%,300px))] compact:w-full compact:rounded-t-[18px] compact:border-0 compact:starting:translate-x-0 compact:starting:translate-y-8'

/** Um erro que veio de fora aparece até a pessoa ver; o próximo, mesmo igual, aparece de novo. */
function useUnseen(text: string | null): [string | null, () => void] {
  const [seen, setSeen] = useState(false)
  const [last, setLast] = useState(text)
  if (text !== last) { setLast(text); setSeen(false) }
  return [seen ? null : text, () => setSeen(true)]
}

function Desk({ session, plan, isAdmin, stage, ad, onBlocked, onBack, onPlayingChange }: SeparationStudioProps & { session: SeparationSession }) {
  const { tracks, click, guide, files } = session
  const { engine, audio, stems, mix } = tracks
  const { duration } = audio
  const [frame] = useState(() => new DeskFrame())
  const fonts = useFontsReady()

  const { view, scroller, corner } = useDeskView({ duration, lanes: stems.length, now: () => engine.now(), playing: () => engine.playing })
  useZoomGestures(scroller, view)
  useFrame(() => {
    engine.checkEnd()
    const t = engine.now()
    const { playing } = engine
    frame.run({ t, playing, left: view.turn(t, playing) })
  })

  const spans = useMemo(() => sectionSpans(guide.cues, duration), [guide.cues, duration])
  const [chosen, setChosen] = useState('vocals')
  const selected = stems.some((s) => s.id === chosen) ? chosen : stems[0]?.id ?? ''
  const [tool, setTool] = useState<StudioTool | null>(null)
  const [sending, setSending] = useState(false)
  // As 12 notas abrem presas no botão TOM do visor.
  const keyAnchor = useRef<HTMLElement | null>(null)
  const [keyOpen, setKeyOpen] = useState(false)
  const openKeys = () => {
    keyAnchor.current = document.querySelector<HTMLElement>('[data-key-button]')
    setKeyOpen(!keyOpen)
  }
  const [notice, setNotice] = useState<string | null>(null)

  // Fora do plano: continua tocável, e quem montou a tela decide o que mostrar.
  const locked: Record<StudioTool, boolean> = { guia: !plan.voiceGuide, bpm: false, baixar: !plan.download && !plan.cloud }
  const feature: Record<StudioTool, BlockedFeature> = { guia: 'voiceGuide', bpm: 'bpmDetection', baixar: 'download' }
  const openTool = (t: StudioTool) => {
    if (tool !== t && locked[t]) { onBlocked(feature[t]); return }
    setTool(tool === t ? null : t)
  }
  const closeTool = () => {
    const inside = document.activeElement?.closest('[data-studio-tool]')
    setTool(null)
    // Quem fechou pelo teclado volta pro botão que abriu.
    if (inside) document.querySelector<HTMLElement>(`[data-tool-button="${tool}"]`)?.focus()
  }

  const transport = useDeskTransport({
    session, view, spans, canMeasure: plan.bpmDetection,
    onClickMade: () => setNotice(DESK_COPY.clickMade(click.bpm.replace('.', ','))),
    onNeedBpm: () => { setTool('bpm'); setNotice(DESK_COPY.clickNeedsBpm) },
  })
  const onDownload = useStable((id: string) => {
    const stem = stems.find((s) => s.id === id)
    if (!plan.download) onBlocked('download')
    else if (stem) void files.download(stem)
  })

  const master = (place: 'linha' | 'baixo', className: string) => (
    <Master place={place} gain={tracks.master} readLevel={() => engine.masterLevel()} frame={frame} onChange={tracks.setMaster} className={className} />
  )

  const playing = audio.playing
  useEffect(() => { onPlayingChange(playing) }, [playing, onPlayingChange])
  const left = useStable(() => onPlayingChange(false))
  useEffect(() => () => left(), [left])

  // O click ou a voz guia acabou de entrar: a faixa nasce em cima, e a tela mostra.
  const hasClick = stems.some((s) => s.id === CLICK_ID)
  const hasGuide = stems.some((s) => s.id === GUIDE_ID)
  const had = useRef({ hasClick, hasGuide })
  useEffect(() => {
    if ((hasClick && !had.current.hasClick) || (hasGuide && !had.current.hasGuide)) view.revealLane(0)
    had.current = { hasClick, hasGuide }
  }, [hasClick, hasGuide, view])

  const pickNext = (dir: 1 | -1) => {
    const i = Math.min(stems.length - 1, Math.max(0, stems.findIndex((s) => s.id === selected) + dir))
    if (stems[i]) setChosen(stems[i].id)
    view.revealLane(i)
  }
  const flip = (what: 'muted' | 'soloed') => { if (selected) tracks.setMix(selected, { [what]: !mix[selected]?.[what] }) }
  const KEYS: Record<DeskKeyAction, () => boolean | void> = {
    toggle: transport.toggle, start: transport.toStart, end: transport.toEnd, loop: transport.toggleLoop, click: transport.toggleClick, fit: view.fit,
    mute: () => flip('muted'), solo: () => flip('soloed'), trackUp: () => pickNext(-1), trackDown: () => pickNext(1),
    barBack: () => transport.step(-1), barForward: () => transport.step(1), zoomIn: () => view.zoomBy(0.1), zoomOut: () => view.zoomBy(-0.1),
    escape: () => { if (tool === null) return false; closeTool() },
  }
  useDeskKeys((action) => KEYS[action](), !sending)

  const [downloadError, hideDownloadError] = useUnseen(tool === 'baixar' ? null : files.downloadError)
  const [clickError, hideClickError] = useUnseen(tool === 'bpm' ? null : click.message)
  const toast: { text: string; tone: NoticeTone; hide(): void } | null =
    downloadError ? { text: downloadError, tone: 'alert', hide: hideDownloadError }
      : clickError ? { text: clickError, tone: 'alert', hide: hideClickError }
        : notice ? { text: notice, tone: 'info', hide: () => setNotice(null) }
          : audio.waiting ? { text: DESK_COPY.waiting, tone: 'info', hide: () => {} } : null

  return (
    <section data-separation-studio="" data-playing={playing} aria-label={DESK_COPY.screen} onMouseDown={keepPointerFocusOff} className={ROOT}>
      <StudioBar
        session={session} transport={transport} spans={spans} frame={frame} keyOpen={keyOpen} sent={stage ? stage.has(session.save.id) : null}
        onBack={() => { engine.pause(); onBack() }} onBpm={() => openTool('bpm')} onKey={openKeys} onSend={() => setSending(true)}
      />
      <LensRow view={view} tool={tool} locked={locked} onTool={openTool} master={master('linha', 'hidden flex-[0_1_200px] short:flex')} />
      <div className="relative flex min-h-0 flex-1">
        <TrackArea
          session={session} view={view} scroller={scroller} corner={corner} transport={transport} spans={spans} selected={selected} frame={frame} fonts={fonts}
          downloadLocked={!plan.download} onSelect={setChosen} onDownload={onDownload} onAddSection={() => openTool('guia')}
        />
        {tool && (
          <div data-studio-tool={tool} className={SLOT}>
            <ToolPanel tool={tool} session={session} plan={plan} isAdmin={isAdmin} onBlocked={onBlocked} onClose={closeTool} />
          </div>
        )}
      </div>
      {ad && <div data-studio-ad="" className="shrink-0 border-t border-ps-ink-0 compact:*:gap-1.5 compact:*:py-2.5">{ad}</div>}
      <footer data-studio-keys="" aria-hidden="true" className="flex min-h-8 items-center overflow-hidden border-t border-ps-ink-0 bg-ps-ink-0 px-4 py-1 text-[11.5px] whitespace-nowrap text-ps-mut max-[1220px]:hidden short:hidden [@media(hover:none)]:hidden">
        {DESK_KEYS.map((k) => (
          <span key={k.does} className="mr-3.5 inline-flex items-center gap-1.5">
            {k.keys.map((key) => <kbd key={key} className="inline-block min-w-5 rounded-[5px] bg-ps-s2 px-1.5 py-0.5 text-center font-ps-sans text-[10.5px] leading-[1.3] font-semibold text-ps-bone inset-ring inset-ring-ps-line-2">{key}</kbd>)}
            {k.does}
          </span>
        ))}
      </footer>
      <MobileNav transport={transport} audio={audio} clickBusy={click.busy === 'click'} view={view} master={master('baixo', 'flex flex-[1.5_1_0]')} />
      <KeyPicker open={keyOpen} anchorRef={keyAnchor} value={session.meta.songKey} onPick={(songKey) => session.setMeta({ songKey })} onClose={() => setKeyOpen(false)} />
      {stage && <SendDialog open={sending} session={session} stage={stage} onClose={() => setSending(false)} />}
      <Toast open={toast !== null} tone={toast?.tone} onClose={() => toast?.hide()} duration={3200} className="top-auto! bottom-14 compact:bottom-[calc(124px+env(safe-area-inset-bottom))]">{toast?.text}</Toast>
    </section>
  )
}
