import { cx } from '../../ui'
import type { DeskFrame } from './deskFrame'
import { DESK_COPY, dbLabel } from './studioCopy'
import { VolumeRail } from './VolumeRail'

export interface MasterProps {
  /** `barra`: na barra de cima. `linha`: na linha das lentes, com o celular deitado. `baixo`: em cima da barra do celular em pé. */
  place: 'barra' | 'linha' | 'baixo'
  gain: number
  readLevel(): number
  frame: DeskFrame
  onChange(gain: number): void
  className?: string
}

const NAME = 'text-ps-micro leading-none font-bold tracking-[0.08em] text-ps-mut'
const VALUE = 'ps-num text-ps-sm leading-none font-medium text-ps-bone'

/**
 * O volume geral, escrito com o nome e o valor. Cada desenho da tela tem o dele, e em todo tamanho um
 * aparece (pedido do dono, 2026-12-20): a conferência de layout reprova o tamanho em que ele some.
 */
export function Master({ place, gain, readLevel, frame, onChange, className }: MasterProps) {
  const value = <span data-master-value="" aria-hidden="true" className={cx(VALUE, 'shrink-0 text-right', place === 'linha' ? 'w-8' : 'min-w-8')}>{dbLabel(gain)}</span>
  const rail = <VolumeRail label={DESK_COPY.masterVolume} gain={gain} readLevel={readLevel} frame={frame} onChange={onChange} className={place === 'linha' ? 'h-7 min-w-11 flex-1' : 'h-6 w-full'} />
  if (place === 'linha') {
    return <div data-studio-master={place} className={cx('min-w-0 items-center gap-2', className)}><span className={NAME}>{DESK_COPY.master}</span>{rail}{value}</div>
  }
  return (
    <div data-studio-master={place} className={cx('min-w-0 flex-col justify-center gap-1', className)}>
      <span className="flex items-center justify-between gap-2"><span className={NAME}>{DESK_COPY.master}</span>{value}</span>
      {rail}
    </div>
  )
}
