import { useRef, useState } from 'react'
import { CLICK_SUBDIVISIONS, CLICK_TYPES, isClickAvailable, unavailableClickTitle, type ClickLibrarySelection } from '../../../../lib/clickLibrary'
import { SEPARATOR_METERS, tempoName } from '../../../../lib/separation/separatorClick'
import { Notice, Switch } from '../../../ui'
import { BPM_COPY, CLICK_COPY, withComma } from '../../toolsCopy'
import type { ToolPanelProps } from '../contracts'
import { BpmField } from './BpmField'
import { PanelFrame } from './PanelFrame'
import { Group, Note, Options, Row, SmallButton, Stepper, WideButton } from './parts'

const signed = (n: number): string => `${n > 0 ? '+' : ''}${n}`

/** BPM E CLICK: o BPM da música, o compasso, o som e a faixa de click alinhada na bateria. */
export function ClickPanel({ tool, session, plan, onBlocked, onClose }: ToolPanelProps) {
  const { click } = session
  const { sel } = click
  const fieldRef = useRef<HTMLInputElement>(null)
  const [asking, setAsking] = useState(false)
  const needsBpm = asking && !click.bpmKnown

  const create = () => {
    // Sem BPM o click sairia em 120, fora da música: o plano com a detecção espera a medida, e os
    // outros pedem o número antes.
    if (click.bpmKnown || plan.bpmDetection) void click.generate()
    else { setAsking(true); fieldRef.current?.focus() }
  }
  const detect = () => { if (plan.bpmDetection) void click.detect(); else onBlocked('bpmDetection') }
  // Tocar no som já escolhido repete a prova, enquanto não há click. Com ele, não refaz à toa.
  const pick = (p: Partial<ClickLibrarySelection>) => {
    const same = (p.type ?? sel.type) === sel.type && (p.subdivision ?? sel.subdivision) === sel.subdivision
    if (!same || !click.hasClick) click.setSel(p)
  }

  const working = click.busy === 'click'
  const info = click.info ? withComma(click.info) : click.bpmKnown ? CLICK_COPY.tempoNote(tempoName(parseFloat(click.bpm))) : CLICK_COPY.unknown

  return (
    <PanelFrame
      tool={tool} title={CLICK_COPY.title} onClose={onClose}
      foot={
        <WideButton tone={click.hasClick ? 'default' : 'primary'} disabled={click.busy !== null} onClick={create}>
          {click.hasClick ? (working ? CLICK_COPY.redoing : CLICK_COPY.redo) : working ? CLICK_COPY.creating : CLICK_COPY.create}
        </WideButton>
      }
    >
      {(click.message || needsBpm) && <Notice tone="alert" role="alert">{click.message ?? CLICK_COPY.needBpm}</Notice>}
      <BpmField bpm={click.bpm} known={click.bpmKnown} fieldRef={fieldRef} onCommit={click.setBpm} onStep={click.step} />
      <div className="grid grid-cols-[1fr_46px_46px] gap-1.5">
        <SmallButton onClick={click.tap}>{CLICK_COPY.tap}</SmallButton>
        <SmallButton aria-label={BPM_COPY.doubleLabel} onClick={() => click.scale(2)}>{BPM_COPY.double}</SmallButton>
        <SmallButton aria-label={BPM_COPY.halfLabel} onClick={() => click.scale(0.5)}>{BPM_COPY.half}</SmallButton>
      </div>
      <Group>
        <WideButton locked={plan.bpmDetection ? null : BPM_COPY.detectLocked} disabled={click.busy === 'bpm'} onClick={detect}>
          {click.busy === 'bpm' ? CLICK_COPY.detecting : CLICK_COPY.detect}
        </WideButton>
        <Note role="status">{info}</Note>
      </Group>
      <Group>
        <span className="ps-label">{BPM_COPY.meter}</span>
        <Options
          even aria-label={BPM_COPY.meter} options={SEPARATOR_METERS.map((m) => ({ value: m, label: m }))}
          value={click.meter} onChange={(m) => { if (m !== click.meter) click.setMeter(m) }}
        />
      </Group>
      <div>
        <Switch label={CLICK_COPY.accent} checked={click.accent} onChange={click.setAccent} />
        {click.accent && (
          <Row>
            <span title={BPM_COPY.moveOneTitle}>{CLICK_COPY.moveOne}</span>
            <Stepper value={signed(click.shift)} back={CLICK_COPY.moveOneBack} forward={CLICK_COPY.moveOneForward} onStep={click.moveOne} />
          </Row>
        )}
      </div>
      <Group>
        <span className="ps-label">{BPM_COPY.sound}</span>
        <Options aria-label={BPM_COPY.sound} options={CLICK_TYPES.map((t) => ({ value: t.id, label: t.label }))} value={sel.type} onChange={(type) => pick({ type })} />
        <Options
          aria-label={BPM_COPY.subdivision} value={sel.subdivision} onChange={(subdivision) => pick({ subdivision })}
          // A combinação sem arquivo (o Saw em 1/16) fica desligada, com o motivo na dica.
          options={CLICK_SUBDIVISIONS.map((s) => {
            const available = isClickAvailable(sel.type, s.id)
            return { value: s.id, label: s.label, disabled: !available, title: available ? undefined : unavailableClickTitle(sel.type, s.id) }
          })}
        />
      </Group>
      <Row dimmed={!click.hasClick}>
        <span className="ps-label">{CLICK_COPY.fine}</span>
        <Stepper value={`${signed(click.offsetMs)} ms`} back={BPM_COPY.syncEarlier} forward={BPM_COPY.syncLater} disabled={!click.hasClick} onStep={(d) => click.nudge(d === 1 ? 10 : -10)} />
      </Row>
      <Note>{CLICK_COPY.note}</Note>
    </PanelFrame>
  )
}
