import type { ReactNode } from 'react'
import { MoveHorizontal, MoveVertical } from 'lucide-react'
import { cx } from '../../ui'
import { DESK_COPY } from './studioCopy'
import type { DeskView } from './useDeskView'

// Lente: trilho fino e neutro (o laranja é de ligado), 44 px de altura pro dedo.
const RANGE =
  'h-ps-touch w-full min-w-11 cursor-pointer appearance-none bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ps-or ' +
  '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-ps-pill [&::-webkit-slider-runnable-track]:bg-ps-s3 ' +
  '[&::-webkit-slider-thumb]:-mt-[5px] [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[color-mix(in_srgb,var(--color-ps-bone)_86%,var(--color-ps-ink))] ' +
  '[&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-ps-pill [&::-moz-range-track]:bg-ps-s3 [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-ps-bone'

function Lens({ icon, label, title, value, onChange, className }: { icon: ReactNode; label: string; title: string; value: number; onChange(v: number): void; className?: string }) {
  return (
    <label title={title} className={cx('flex min-w-0 cursor-pointer items-center gap-[7px] text-ps-mut', className)}>
      {icon}
      <input
        type="range" min={0} max={100} step={1} value={Math.round(value * 100)} aria-label={label} onChange={(e) => onChange(Number(e.target.value) / 100)}
        // Depois do mouse as setas voltam a ser da mesa, e não da lente.
        onPointerUp={(e) => e.currentTarget.blur()} className={RANGE}
      />
    </label>
  )
}

const SMALL = 'size-[15px] shrink-0'

/** Os dois zooms: a largura da música e a altura das faixas. Ficam na linha das lentes e, no celular em pé, junto do MASTER. */
export function Lenses({ view, className }: { view: DeskView; /** De cada um, na ordem. */ className: readonly [string, string] }) {
  return (
    <>
      <Lens icon={<MoveHorizontal aria-hidden="true" className={SMALL} />} label={DESK_COPY.zoom} title={DESK_COPY.zoomTitle} value={view.zoom} onChange={(v) => view.zoomTo(v)} className={className[0]} />
      <Lens icon={<MoveVertical aria-hidden="true" className={SMALL} />} label={DESK_COPY.height} title={DESK_COPY.height} value={view.laneZoom} onChange={view.setLaneZoom} className={className[1]} />
    </>
  )
}
