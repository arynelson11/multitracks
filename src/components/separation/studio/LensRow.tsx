import type { ReactNode } from 'react'
import { Download, Lock, Megaphone, MoveHorizontal, MoveVertical, Scan } from 'lucide-react'
import { cx } from '../../ui'
import { Icon } from '../../stage/icons'
import type { StudioTool } from './contracts'
import { DESK_COPY } from './studioCopy'
import { FollowIcon } from './studioIcons'
import type { DeskView } from './useDeskView'

export interface LensRowProps {
  view: DeskView
  tool: StudioTool | null
  /** Fora do plano: o cadeado aparece, e o toque continua valendo. */
  locked: Readonly<Record<StudioTool, boolean>>
  onTool(tool: StudioTool): void
}

// O botão tem 44 px de altura e o desenho, 32 (30 no celular deitado): a linha fica baixa sem apertar o dedo.
const PILL = 'group/pill -my-0.5 grid h-ps-touch shrink-0 place-items-center select-none focus-visible:outline-none'
const FACE =
  'flex h-8 items-center gap-[7px] rounded-[9px] px-[11px] text-ps-sm font-bold tracking-[0.1em] whitespace-nowrap inset-ring transition-[background-color,box-shadow,color,scale] duration-150 group-active/pill:scale-[0.97] group-focus-visible/pill:outline-2 group-focus-visible/pill:outline-offset-2 group-focus-visible/pill:outline-ps-or short:h-[30px]'
const TONES = {
  off: 'bg-ps-s1 text-ps-bone inset-ring-ps-line group-hover/pill:inset-ring-ps-line-2',
  quiet: 'bg-ps-s1 text-ps-mut inset-ring-ps-line group-hover/pill:inset-ring-ps-line-2',
  neutral: 'bg-ps-s3 text-ps-bone inset-ring-ps-line-2',
  on: 'bg-ps-or-soft text-ps-or inset-ring-ps-or-line',
} as const

function Pill({ icon, text, title, pressed, tone, tool, onPress }: { icon: ReactNode; text: string; title?: string; pressed?: boolean; tone: keyof typeof TONES; tool?: StudioTool; onPress(): void }) {
  return (
    <button type="button" data-tool-button={tool} aria-pressed={pressed} title={title} onClick={onPress} className={PILL}>
      <span className={cx(FACE, TONES[tone])}>{icon}{text}</span>
    </button>
  )
}

// Lente: trilho fino e neutro (o laranja é de ligado), 44 px de altura pro dedo.
const RANGE =
  'h-ps-touch min-w-0 cursor-pointer appearance-none bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ps-or ' +
  '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-ps-pill [&::-webkit-slider-runnable-track]:bg-ps-s3 ' +
  '[&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[color-mix(in_srgb,var(--color-ps-bone)_86%,var(--color-ps-ink))] ' +
  '[&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-ps-pill [&::-moz-range-track]:bg-ps-s3 [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-ps-bone'

function Lens({ icon, label, title, value, onChange, className, width }: { icon: ReactNode; label: string; title: string; value: number; onChange(v: number): void; className?: string; width: string }) {
  return (
    <label title={title} className={cx('flex min-w-0 cursor-pointer items-center gap-[7px] text-ps-mut', className)}>
      {icon}
      <input
        type="range" min={0} max={100} step={1} value={Math.round(value * 100)} aria-label={label} onChange={(e) => onChange(Number(e.target.value) / 100)}
        // Depois do mouse as setas voltam a ser da mesa, e não da lente.
        onPointerUp={(e) => e.currentTarget.blur()} className={cx(RANGE, width)}
      />
    </label>
  )
}

const SMALL = 'size-[15px] shrink-0'

/** A linha de baixo da barra: o zoom e a altura das faixas, CABER e SEGUIR, e as três ferramentas. */
export function LensRow({ view, tool, locked, onTool }: LensRowProps) {
  const tools: ReadonlyArray<{ id: StudioTool; text: string; icon: ReactNode; lockedTitle?: string }> = [
    { id: 'guia', text: DESK_COPY.guide, icon: <Megaphone aria-hidden="true" className={SMALL} />, lockedTitle: DESK_COPY.guideLocked },
    { id: 'bpm', text: DESK_COPY.bpmTool, icon: <Icon name="metro" className={SMALL} /> },
    { id: 'baixar', text: DESK_COPY.download, icon: <Download aria-hidden="true" className={SMALL} />, lockedTitle: DESK_COPY.downloadLocked },
  ]
  return (
    <div data-studio-lens="" className="flex min-h-ps-touch items-center justify-between gap-3 border-b border-ps-ink-0 bg-ps-ink pr-[max(16px,env(safe-area-inset-right))] pl-[max(16px,env(safe-area-inset-left))] max-[900px]:px-3 compact:hidden short:min-h-[38px]">
      <div role="group" aria-label={DESK_COPY.lenses} className="flex min-w-0 items-center gap-2">
        <Lens icon={<MoveHorizontal aria-hidden="true" className={SMALL} />} label={DESK_COPY.zoom} title={DESK_COPY.zoomTitle} value={view.zoom} onChange={(v) => view.zoomTo(v)} width="w-[104px]" className="mr-2 short:-my-1" />
        <Lens icon={<MoveVertical aria-hidden="true" className={SMALL} />} label={DESK_COPY.height} title={DESK_COPY.height} value={view.laneZoom} onChange={view.setLaneZoom} width="w-[76px]" className="mr-2 max-[1020px]:hidden" />
        <Pill icon={<Scan aria-hidden="true" className={SMALL} />} text={DESK_COPY.fit} title={DESK_COPY.fitTitle} tone="off" onPress={view.fit} />
        <Pill icon={<FollowIcon className={SMALL} />} text={DESK_COPY.follow} title={DESK_COPY.followTitle} pressed={view.follow} tone={view.follow ? 'neutral' : 'quiet'} onPress={view.toggleFollow} />
      </div>
      <div role="group" aria-label={DESK_COPY.tools} className="flex shrink-0 items-center gap-2">
        {tools.map((t) => (
          <Pill key={t.id} tool={t.id} icon={locked[t.id] ? <Lock aria-hidden="true" className={SMALL} /> : t.icon} text={t.text} title={locked[t.id] ? t.lockedTitle : undefined} pressed={tool === t.id} tone={tool === t.id ? 'on' : 'off'} onPress={() => onTool(t.id)} />
        ))}
      </div>
    </div>
  )
}
