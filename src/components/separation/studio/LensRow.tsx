import type { ReactNode } from 'react'
import { Download, Lock, Megaphone, Scan } from 'lucide-react'
import { cx } from '../../ui'
import { Icon } from '../../stage/icons'
import type { StudioTool } from './contracts'
import { Lenses } from './Lens'
import { DESK_COPY } from './studioCopy'
import { FollowIcon } from './studioIcons'
import type { DeskView } from './useDeskView'

export interface LensRowProps {
  view: DeskView
  tool: StudioTool | null
  /** Fora do plano: o cadeado aparece, e o toque continua valendo. */
  locked: Readonly<Record<StudioTool, boolean>>
  onTool(tool: StudioTool): void
  /** O MASTER do celular deitado, entre as lentes e as ferramentas. */
  master: ReactNode
}

// O botão tem 44 px de altura e o desenho, 32 (30 no celular deitado): a linha fica baixa sem apertar o dedo.
const PILL = 'group/pill -my-0.5 grid h-ps-touch min-w-ps-touch shrink-0 place-items-center select-none focus-visible:outline-none'
const FACE =
  'flex h-8 items-center gap-[7px] rounded-[9px] px-[11px] text-ps-sm font-bold tracking-[0.1em] whitespace-nowrap inset-ring transition-[background-color,box-shadow,color,scale] duration-150 group-active/pill:scale-[0.97] group-focus-visible/pill:outline-2 group-focus-visible/pill:outline-offset-2 group-focus-visible/pill:outline-ps-or ' +
  'compact:gap-1 compact:px-2 compact:tracking-[0.05em] max-[350px]:px-1.5 max-[350px]:tracking-[0.01em] short:h-[30px] short:max-[900px]:gap-1 short:max-[900px]:px-2 short:max-[900px]:tracking-[0.05em]'
const TONES = {
  off: 'bg-ps-s1 text-ps-bone inset-ring-ps-line group-hover/pill:inset-ring-ps-line-2',
  quiet: 'bg-ps-s1 text-ps-mut inset-ring-ps-line group-hover/pill:inset-ring-ps-line-2',
  neutral: 'bg-ps-s3 text-ps-bone inset-ring-ps-line-2',
  on: 'bg-ps-or-soft text-ps-or inset-ring-ps-or-line',
} as const

// Sem largura pra tudo (celular, e tela estreita), o desenho sai e o nome fica; o cadeado fica sempre.
const DRAWING = 'contents max-[760px]:hidden compact:hidden short:max-[900px]:hidden'
const LONG = 'compact:hidden short:max-[900px]:hidden'
const SHORT = 'hidden compact:inline short:max-[900px]:inline'

interface PillProps { icon: ReactNode; text: string; short?: string; locked?: boolean; title?: string; pressed?: boolean; tone: keyof typeof TONES; mark?: Record<string, string>; onPress(): void }

function Pill({ icon, text, short, locked = false, title, pressed, tone, mark, onPress }: PillProps) {
  return (
    <button type="button" {...mark} aria-label={text} aria-pressed={pressed} title={title} onClick={onPress} className={PILL}>
      <span className={cx(FACE, TONES[tone])}>
        {locked ? <Lock aria-hidden="true" className={SMALL} /> : <span className={DRAWING}>{icon}</span>}
        {short === undefined ? text : <><span className={LONG}>{text}</span><span className={SHORT}>{short}</span></>}
      </span>
    </button>
  )
}

const SMALL = 'size-[15px] shrink-0'

/**
 * A linha embaixo da barra: os zooms, CABER e SEGUIR, e as três ferramentas, em qualquer tela. No celular
 * em pé os zooms ficam embaixo, junto do MASTER; deitado, o MASTER vem pra cá.
 */
export function LensRow({ view, tool, locked, onTool, master }: LensRowProps) {
  const tools: ReadonlyArray<{ id: StudioTool; text: string; short?: string; icon: ReactNode; lockedTitle?: string }> = [
    { id: 'guia', text: DESK_COPY.guide, short: DESK_COPY.guideShort, icon: <Megaphone aria-hidden="true" className={SMALL} />, lockedTitle: DESK_COPY.guideLocked },
    { id: 'bpm', text: DESK_COPY.bpmTool, short: DESK_COPY.bpmToolShort, icon: <Icon name="metro" className={SMALL} /> },
    { id: 'baixar', text: DESK_COPY.download, icon: <Download aria-hidden="true" className={SMALL} />, lockedTitle: DESK_COPY.downloadLocked },
  ]
  return (
    <div data-studio-lens="" className="flex min-h-ps-touch items-center justify-between gap-3 border-b border-ps-ink-0 bg-ps-ink pr-[max(16px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))] max-[900px]:px-3 compact:min-h-10 compact:gap-1 compact:px-2.5 max-[350px]:px-1.5 short:min-h-[38px] short:gap-2.5 short:pr-[max(12px,env(safe-area-inset-right))] short:pl-[max(12px,env(safe-area-inset-left))]">
      <div role="group" aria-label={DESK_COPY.lenses} className="flex min-w-0 flex-[0_1_auto] items-center gap-2 compact:gap-1.5 max-[350px]:gap-1">
        <Lenses view={view} className={['mr-2 flex-[0_1_126px] compact:hidden short:-my-1 short:mr-0', 'mr-2 flex-[0_1_98px] compact:hidden short:-my-1 short:mr-0']} />
        <Pill mark={{ 'data-lens-fit': '' }} icon={<Scan aria-hidden="true" className={SMALL} />} text={DESK_COPY.fit} title={DESK_COPY.fitTitle} tone="off" onPress={view.fit} />
        <Pill mark={{ 'data-lens-follow': '' }} icon={<FollowIcon className={SMALL} />} text={DESK_COPY.follow} title={DESK_COPY.followTitle} pressed={view.follow} tone={view.follow ? 'neutral' : 'quiet'} onPress={view.toggleFollow} />
      </div>
      {master}
      <div role="group" aria-label={DESK_COPY.tools} className="flex shrink-0 items-center gap-2 compact:gap-1.5 max-[350px]:gap-1">
        {tools.map((t) => (
          <Pill key={t.id} mark={{ 'data-tool-button': t.id }} icon={t.icon} text={t.text} short={t.short} locked={locked[t.id]} title={locked[t.id] ? t.lockedTitle : undefined} pressed={tool === t.id} tone={tool === t.id ? 'on' : 'off'} onPress={() => onTool(t.id)} />
        ))}
      </div>
    </div>
  )
}
