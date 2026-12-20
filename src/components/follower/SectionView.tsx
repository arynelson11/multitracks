import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { CornerUpLeft, Repeat } from 'lucide-react'
import type { FollowerState } from '../../hooks/useLiveSync'
import { Button, Chip, cx } from '../ui'
import { Icon } from '../stage/icons'
import { ArmedStrip } from './ArmedStrip'
import { FitText } from './FitText'
import { loopsNow, sectionColor } from './format'
import type { SendCommand } from './types'

const NAME_PX = [120, 108, 96, 84, 74, 64, 56, 48, 42, 36, 30] as const
const NAME_COMPACT_PX = [56, 48, 42, 36, 30, 26] as const
const NEXT_PX = [34, 30, 26, 22, 19] as const
const NEXT_COMPACT_PX = [24, 21, 18] as const
/** Repetições que a pessoa escolhe antes de armar: de 1 a 9 vezes. */
const MAX_REPEATS = 9

/**
 * SEÇÃO: em que parte a música está, pra ler de longe, com a próxima (ou o pulo armado e a contagem).
 * Pra quem controla, com o controle das seções liberado (Studio), vem junto a lista pra repetir,
 * repetir sem parar e voltar pra uma parte: embaixo no celular em pé, ao lado com ele deitado.
 */
export function SectionView({ state, sendCommand }: { state: FollowerState; sendCommand: SendCommand }) {
  const commands = state.controlEnabled && state.bandSectionsEnabled && state.sections.length > 0
  return (
    // Em pé, com os comandos, a visão inteira rola (numa tela baixa a lista fica com a altura toda); deitado, só a lista.
    <div className={cx('flex h-full flex-col', commands && 'overflow-y-auto overscroll-contain short:flex-row short:overflow-hidden')}>
      <SectionNow state={state} compact={commands} />
      {commands && <SectionCommands state={state} sendCommand={sendCommand} />}
    </div>
  )
}

/** A seção de agora, grande, e o que vem depois dela. */
function SectionNow({ state, compact }: { state: FollowerState; compact: boolean }) {
  const now = state.currentMarker?.label.trim() || null
  const next = state.nextMarkerLabel?.trim() || null
  const color = sectionColor(state.sections, now, state.currentMarker?.color)
  return (
    <div
      style={{ '--ps-c': color } as React.CSSProperties}
      className={cx(
        'flex min-w-0 flex-col items-center justify-center-safe text-center',
        now && 'bg-[radial-gradient(ellipse_at_50%_35%,color-mix(in_srgb,var(--ps-c)_16%,transparent),transparent_70%)]',
        compact ? 'shrink-0 gap-3 px-4 pt-4 pb-3 short:min-h-0 short:flex-1 short:px-5 short:py-3' : 'min-h-0 flex-1 gap-5 px-5 py-4 short:gap-2 short:py-1',
      )}
    >
      {now ? (
        <>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-ps-xs bg-(--ps-c) px-2.5 py-1.5 text-ps-base leading-none font-extrabold tracking-[0.12em] text-ps-ink-0 short:py-1">
            AGORA{loopsNow(state) && <Repeat aria-label="repetindo sem parar" className="size-3.5" strokeWidth={3} />}
          </span>
          <FitText text={now} sizes={compact ? NAME_COMPACT_PX : NAME_PX} share={compact ? undefined : state.armed ? 0.34 : 0.5} className="w-full leading-[1.04] font-extrabold tracking-[-0.01em]" style={{ color }} />
        </>
      ) : next && !state.armed ? (
        // Antes da primeira seção: o que vem, grande, sem o selo AGORA.
        <>
          <span className="text-ps-base leading-none font-bold tracking-[0.12em] text-ps-mut">PRÓXIMA</span>
          <FitText text={next} sizes={NAME_COMPACT_PX} className="w-full leading-[1.04] font-extrabold tracking-[-0.01em]" style={{ color: sectionColor(state.sections, next) }} />
        </>
      ) : (
        <span className="text-[22px] leading-tight font-bold text-ps-mut">Sem seção agora</span>
      )}
      {loopsNow(state) && !compact && <span className="text-ps-md font-semibold text-ps-mut">repetindo sem parar</span>}
      {state.armed ? (
        <ArmedStrip
          armed={state.armed} countBeat={state.countBeat} countTotal={state.countTotal} large={!compact}
          className={compact ? 'min-h-14 w-full max-w-md' : 'w-full max-w-lg short:max-w-2xl short:flex-row short:gap-6 short:py-2'}
        />
      ) : next && now ? (
        <div className={cx('flex max-w-full min-w-0 items-center', compact ? 'gap-2.5 short:flex-col short:gap-1.5' : 'w-full flex-col gap-1.5')}>
          <span className="shrink-0 text-ps-base leading-none font-bold tracking-[0.12em] text-ps-mut">PRÓXIMA</span>
          <FitText text={next} sizes={compact ? NEXT_COMPACT_PX : NEXT_PX} className={cx('min-w-0 leading-[1.1] font-extrabold tracking-[0.01em]', !compact && 'w-full')} style={{ color: sectionColor(state.sections, next) }} />
        </div>
      ) : null}
    </div>
  )
}

/** "Repetindo Refrão, faltam 2" ou "Repetindo Refrão sem parar". */
function loopText(state: FollowerState): string {
  const loop = state.activeLoop
  if (!loop) return ''
  const label = state.sections[loop.index]?.label ?? ''
  const name = label ? `Repetindo ${label}` : 'Repetindo'
  if (loop.remaining === 'infinite') return `${name} sem parar`
  return `${name}, ${loop.remaining === 1 ? 'falta 1' : `faltam ${loop.remaining}`}`
}

/** No tablet a lista não estica: o nome e os botões da mesma linha ficam perto. */
const WIDTH = 'mx-auto w-full max-w-3xl px-ps-gutter'

/** O que fazem os dois botões só de ícone de cada linha (o nome deles, pro leitor de tela, está no botão). */
function Legend({ className }: { className: string }) {
  return (
    <span aria-hidden="true" className={cx('flex-wrap items-center gap-x-2.5 gap-y-1 text-ps-sm leading-none text-ps-mut', className)}>
      <span className="inline-flex items-center gap-1"><Icon name="inf" className="size-3.5" />sem parar</span>
      <span className="inline-flex items-center gap-1"><CornerUpLeft className="size-3.5" />volta no fim da atual</span>
    </span>
  )
}

const ROW = 'relative isolate flex min-h-14 items-center gap-1.5 overflow-clip rounded-ps-lg py-1.5 pr-1.5 pl-4'
const ROW_ARMED =
  'bg-ps-s1 inset-ring-2 inset-ring-ps-arm bg-[image:repeating-linear-gradient(-45deg,color-mix(in_srgb,var(--color-ps-arm)_7.5%,transparent)_0_7px,transparent_7px_14px)]'
const ROW_NOW = 'bg-[color-mix(in_srgb,var(--ps-c)_20%,var(--color-ps-s1))] inset-ring-2 inset-ring-(--ps-c)'
const ROW_IDLE = 'bg-ps-s1 inset-ring inset-ring-ps-line'
const STEP = 'grid size-11 shrink-0 place-items-center rounded-ps-md text-ps-bone active:bg-ps-s3 disabled:opacity-35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or'

/** Os comandos de seção da banda: quantas vezes repetir (ou o loop de agora, com o Sair) e a lista. */
function SectionCommands({ state, sendCommand }: { state: FollowerState; sendCommand: SendCommand }) {
  const [repeat, setRepeat] = useState(2)
  const boxRef = useRef<HTMLDivElement>(null)
  const nowRef = useRef<HTMLLIElement>(null)
  // Deitado, a lista rola sozinha e abre com a seção de agora à vista. Só ao abrir: depois, ela nunca anda
  // embaixo do dedo. Em pé quem rola é a visão inteira, que abre no começo, com o nome grande.
  useEffect(() => {
    const box = boxRef.current
    if (box && box.scrollHeight > box.clientHeight + 1) nowRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  const loop = state.activeLoop
  const times = repeat === 1 ? '1 vez' : `${repeat} vezes`
  return (
    <div ref={boxRef} className="shrink-0 scroll-pt-[64px] border-t border-ps-line short:min-h-0 short:flex-[1.25] short:overflow-y-auto short:overscroll-contain short:border-t-0 short:border-l">
      {/* Presa no alto: as vezes e o SAIR continuam à mão com a lista rolada. */}
      <div className="sticky top-0 z-10 bg-ps-ink">
        <div className={cx(WIDTH, 'flex min-h-[60px] items-center justify-between gap-3 py-2')}>
          {loop ? (
            <>
              <span className="inline-flex min-w-0 flex-1 items-center gap-2 text-ps-md leading-tight font-bold text-ps-or">
                <Icon name="loop" className="size-[18px]" />
                <span className="min-w-0 break-words">{loopText(state)}</span>
              </span>
              <Button aria-label="Sair da repetição" icon={<Icon name="x" className="size-4" />} onClick={() => sendCommand('cancel-loop')}>SAIR</Button>
            </>
          ) : (
            <>
              <span className="flex min-w-0 flex-col gap-1.5">
                <span className="ps-label leading-none">Repetir</span>
                <Legend className="flex short:hidden" />
              </span>
              <span role="group" aria-label="Quantas vezes repetir" className="flex shrink-0 items-center rounded-ps-md bg-ps-s2 inset-ring inset-ring-ps-line">
                <button type="button" aria-label="Menos vezes" disabled={repeat <= 1} onClick={() => setRepeat((n) => Math.max(1, n - 1))} className={STEP}>
                  <Icon name="minus" className="size-4" />
                </button>
                <span className="ps-num min-w-9 text-center text-ps-md font-bold">{repeat}x</span>
                <button type="button" aria-label="Mais vezes" disabled={repeat >= MAX_REPEATS} onClick={() => setRepeat((n) => Math.min(MAX_REPEATS, n + 1))} className={STEP}>
                  <Icon name="plus" className="size-4" />
                </button>
              </span>
            </>
          )}
        </div>
      </div>
      {!loop && <Legend className={cx(WIDTH, 'hidden pb-2 short:flex')} />}
      <ul aria-label="Seções da música" className={cx(WIDTH, 'flex flex-col gap-1.5 pb-3')}>
        {state.sections.map((section, i) => {
          const isNow = state.currentMarker?.label === section.label
          const isLoop = loop?.index === i
          const isArmed = state.armed?.index === i
          return (
            <li key={i} ref={isNow ? nowRef : undefined} style={{ '--ps-c': section.color } as React.CSSProperties} className={cx(ROW, isArmed ? ROW_ARMED : isNow ? ROW_NOW : ROW_IDLE)}>
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1.5 bg-(--ps-c)" />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                {(isArmed || isNow) && (
                  <span className={cx('rounded-[5px] px-1.5 py-[3px] text-ps-micro leading-none font-extrabold tracking-[0.1em]', isArmed ? 'bg-ps-arm text-ps-ink' : 'bg-(--ps-c) text-ps-ink-0')}>
                    {isArmed ? (state.armed?.kind === 'repete' ? 'REPETE' : 'PRÓXIMA') : 'AGORA'}
                  </span>
                )}
                <span className="w-full text-ps-md leading-[1.1] font-extrabold tracking-[0.02em] break-words">{section.label}</span>
              </span>
              <Chip on={isLoop && loop?.remaining !== 'infinite'} aria-label={`Repetir ${section.label} ${times}`} title={`Repetir ${times}`} onClick={() => sendCommand('arm-loop', { index: i, value: repeat })}>
                <Icon name="loop" className="size-4" />{repeat}x
              </Chip>
              <Chip on={isLoop && loop?.remaining === 'infinite'} aria-label={`Repetir ${section.label} sem parar`} title="Repetir até sair" onClick={() => sendCommand('arm-loop', { index: i, value: -1 })}>
                <Icon name="inf" className="size-[18px]" />
              </Chip>
              <Chip aria-label={`Voltar pra ${section.label} no fim da atual`} title="Voltar pra esta seção no fim da atual" onClick={() => sendCommand('arm-jump', { index: i })}>
                <CornerUpLeft aria-hidden="true" className="size-[18px]" />
              </Chip>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
