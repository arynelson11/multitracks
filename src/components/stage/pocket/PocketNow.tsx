import { useLayoutEffect, useRef, useState } from 'react'
import type React from 'react'
import { isSelfLoop } from '../../../lib/sectionArm'
import type { StageClock, StageView } from '../../../lib/stageContracts'
import { countState } from '../../../lib/transitionView'
import { ArmedStrip } from '../../follower/ArmedStrip'
import { FitText } from '../../follower/FitText'
import { cx } from '../../ui'
import { liveArmedOf } from '../buildStageView'
import { Icon } from '../icons'
import { padMeta, padProgress } from '../sectionPadMeta'
import { setText } from '../stageDom'
import { useFrame } from '../useFrame'

export interface PocketNowProps {
  view: Pick<StageView, 'sections' | 'currentSection' | 'intent' | 'transition'>
  clock: Pick<StageClock, 'heardNow' | 'position'>
  onCancel(): void
  className?: string
}

const NAME_PX = [17, 15, 13, 11.5] as const
// A atual como o botão AGORA da botoeira; a próxima, só o texto com a faixa da cor (não é botão). Com o celular
// deitado, tudo numa linha só.
const BOX = 'relative isolate flex min-h-[46px] min-w-0 flex-col justify-center gap-1 py-1.5 pr-2.5 pl-4 low:min-h-10 low:gap-0.5 low:py-[5px] max-[349px]:pr-2 max-[349px]:pl-3.5 short:min-h-9 short:flex-row short:items-center short:justify-start short:gap-2.5 short:py-1'
const STRIP = 'pointer-events-none absolute inset-y-0 left-0 w-1.5 bg-(--ps-c)'
const NAME = 'relative w-full leading-[1.1] font-extrabold tracking-[0.02em] short:w-auto short:min-w-0 short:flex-1'
// "comp." na frente do compasso, só onde ele cabe inteiro ao lado do AGORA (a largura de dentro, pelo número de dígitos).
const BARS_WORD = ['@min-[112px]:inline', '@min-[125px]:inline', '@min-[138px]:inline'] as const

/** Quantos tempos da contagem do pulo já foram ouvidos (nulo fora dela). Só renderiza quando o número muda. */
function useCountBeat(transition: StageView['transition'], clock: PocketNowProps['clock']): number | null {
  const [beat, setBeat] = useState<number | null>(null)
  useFrame(() => {
    const now = transition?.committed ? countState(transition, clock.heardNow()).currentLabel : null
    setBeat((b) => (b === now ? b : now))
  }, transition !== null)
  return transition?.committed ? beat : null
}

/**
 * Onde a música está, em qualquer aba: a seção de agora na cor dela, com o compasso e o andamento, e a próxima;
 * com um pulo armado, o aviso branco com as bolinhas da contagem (o do celular da banda) e o X que cancela.
 */
export function PocketNow({ view, clock, onCancel, className }: PocketNowProps) {
  const { sections, currentSection, intent, transition } = view
  const now = sections.find((s) => s.index === currentSection) ?? null
  const next = sections.find((s) => s.start > (now?.start ?? -1)) ?? null
  const armed = liveArmedOf(view)
  const beat = useCountBeat(transition, clock)
  const total = transition?.committed && transition.countTotal > 0 ? transition.countTotal : null
  const fill = useRef<HTMLSpanElement>(null)
  const bar = useRef<HTMLSpanElement>(null)

  const paint = () => {
    if (!now || !fill.current || !bar.current) return
    const position = clock.position()
    const v = `scaleX(${Math.round(padProgress(now, position) * 1000) / 1000})`
    if (fill.current.style.transform !== v) fill.current.style.transform = v
    const meta = padMeta(now, now.index, { current: now.index, position, transition: null, heardNow: 0 }).replace('comp. ', '')
    // Sem compassos são dois tempos ("0:34/0:52"): com o pulo armado a caixa encolhe e fica só o que já tocou.
    setText(bar.current, armed && now.bars === null ? meta.split('/')[0] : meta)
  }
  useLayoutEffect(paint)
  useFrame(paint, now !== null)

  if (sections.length === 0) return null
  return (
    <div data-pocket-now="" className={cx('grid min-w-0 items-stretch gap-2', armed ? 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : 'grid-cols-[minmax(0,9fr)_minmax(0,11fr)]', className)}>
      {now ? (
        <div
          key={now.index} style={{ '--ps-c': now.color } as React.CSSProperties}
          className={cx(BOX, '@container animate-ps-land overflow-clip rounded-ps-lg bg-[color-mix(in_srgb,var(--ps-c)_16%,var(--color-ps-s1))] inset-ring-2 inset-ring-(--ps-c)')}
        >
          <span ref={fill} aria-hidden="true" className="pointer-events-none absolute inset-0 origin-left scale-x-0 bg-[color-mix(in_srgb,var(--ps-c)_20%,transparent)]" />
          <span aria-hidden="true" className={STRIP} />
          <span className="relative flex items-center justify-between gap-2 max-[349px]:gap-1 short:contents">
            <span className="relative inline-flex shrink-0 items-center gap-1 rounded-[5px] bg-(--ps-c) px-1.5 py-[3px] text-ps-micro leading-none font-extrabold tracking-[0.1em] text-ps-ink-0 max-[349px]:tracking-normal">
              AGORA{isSelfLoop(intent, currentSection) && <Icon name="loop" className="size-2.5 stroke-3" />}
            </span>
            <span title="Compasso da seção" className="relative flex items-baseline gap-1 text-ps-sm leading-none whitespace-nowrap text-ps-bone/85 max-[349px]:text-ps-micro short:order-last">
              {!armed && now.bars !== null && <span className={cx('hidden text-ps-bone/65', BARS_WORD[Math.min(3, String(Math.floor(now.bars)).length) - 1])}>comp.</span>}
              <span ref={bar} data-now-bar="" className="ps-num" />
            </span>
          </span>
          <FitText text={now.label} sizes={NAME_PX} className={NAME} />
        </div>
      ) : (
        <p className="flex min-h-[46px] items-center text-ps-sm leading-tight text-ps-mut low:min-h-10 short:min-h-9">A música ainda não chegou na primeira seção.</p>
      )}
      {armed ? (
        <div className="relative flex min-w-0">
          <ArmedStrip stacked armed={armed} countBeat={beat} countTotal={total} className="min-h-[46px] min-w-0 flex-1 pr-9! low:min-h-10 low:py-[5px]! short:min-h-9 short:py-1!" />
          <button
            type="button" aria-label={`Cancelar o pulo pra ${armed.label}`} title="Cancelar o pulo" onClick={onCancel}
            className="absolute top-1/2 right-0 grid h-full min-h-ps-touch w-ps-touch -translate-y-1/2 place-items-center rounded-r-ps-lg text-ps-bone active:bg-ps-s3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or"
          ><Icon name="x" className="size-[18px]" /></button>
        </div>
      ) : (
        <div style={next ? { '--ps-c': next.color } as React.CSSProperties : undefined} className={BOX}>
          {next && <span aria-hidden="true" className="pointer-events-none absolute inset-y-1.5 left-0 w-1 rounded-full bg-(--ps-c)" />}
          <span className="py-[3px] text-ps-micro leading-none font-bold tracking-[0.1em] text-ps-mut">{next ? 'PRÓXIMA' : 'ÚLTIMA SEÇÃO'}</span>
          {next && <FitText text={next.label} sizes={NAME_PX} className={cx(NAME, 'text-ps-bone/80')} />}
        </div>
      )}
    </div>
  )
}
