import { useState } from 'react'
import { isSectionCue } from '../../../../lib/separation/timeline'
import { sectionColor } from '../../../../lib/separation/tracks'
import { GUIDE_DYNAMICS, GUIDE_SECTIONS, type GuideCueOption } from '../../../../lib/separation/voiceGuide'
import { Icon } from '../../../stage/icons'
import { Notice } from '../../../ui'
import { GUIDE_COPY } from '../../toolsCopy'
import type { ToolPanelProps } from '../contracts'
import { CueRow } from './CueRow'
import { PanelFrame } from './PanelFrame'
import { Group, Note, Options, Row, TextButton, WideButton } from './parts'

/** As partes que aparecem em quase toda música. O resto do catálogo fica no "Mostrar todas". */
const COMMON = ['Intro', 'Verso 1', 'Verso 2', 'Pré-Refrão', 'Refrão 1', 'Refrão 2', 'Ponte', 'Interlúdio', 'Solo', 'Instrumental', 'Tag', 'Final']
const COMMON_SECTIONS = COMMON.flatMap((label) => GUIDE_SECTIONS.filter((o) => o.label === label))

type Kind = 'secoes' | 'dinamicas'

function CueChip({ option, onAdd }: { option: GuideCueOption; onAdd(o: GuideCueOption): void }) {
  return (
    <button
      type="button" data-cue-chip="" onClick={() => onAdd(option)}
      className="inline-flex min-h-ps-touch min-w-0 items-center justify-center gap-1.5 rounded-ps-md bg-ps-s2 px-[5px] py-1 text-[12px] leading-[1.15] font-bold inset-ring inset-ring-ps-line transition-[box-shadow,transform] duration-150 hover:inset-ring-ps-line-2 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or"
    >
      {isSectionCue(option) && <span aria-hidden="true" data-cue-dot="" className="size-[7px] shrink-0 rounded-full" style={{ backgroundColor: sectionColor(option.label) }} />}
      {option.label}
    </button>
  )
}

/** VOZ GUIA: detectar as seções, marcar na agulha, a lista e a faixa feita com ela. */
export function GuidePanel({ tool, session, plan, onBlocked, onClose }: ToolPanelProps) {
  const { guide, tracks } = session
  const [kind, setKind] = useState<Kind>('secoes')
  const [all, setAll] = useState(false)
  const options = kind === 'dinamicas' ? GUIDE_DYNAMICS : all ? GUIDE_SECTIONS : COMMON_SECTIONS
  const locked = plan.voiceGuide ? null : GUIDE_COPY.locked
  /** A voz guia é paga: fora do plano, o toque vai pra quem monta a tela. */
  const paid = (run: () => void) => { if (plan.voiceGuide) run(); else onBlocked('voiceGuide') }
  const detecting = guide.busy === 'detect'
  const rendering = guide.busy === 'render'
  const total = guide.cues.length

  const foot = total > 0 && (
    <>
      {guide.hasGuide && guide.pending && <Note role="status">{GUIDE_COPY.pending}</Note>}
      <WideButton tone={guide.pending ? 'primary' : 'default'} disabled={guide.busy !== null} locked={locked} onClick={() => paid(() => void guide.commit())}>
        {guide.hasGuide ? (rendering ? GUIDE_COPY.updating : GUIDE_COPY.update) : rendering ? GUIDE_COPY.creating : GUIDE_COPY.create}
      </WideButton>
    </>
  )

  return (
    <PanelFrame tool={tool} title={GUIDE_COPY.title} onClose={onClose} foot={foot}>
      {guide.message && <Notice tone="alert" role="alert">{guide.message}</Notice>}
      <WideButton icon={<Icon name="mark" className="size-[17px]" />} disabled={guide.busy !== null} locked={locked} onClick={() => paid(() => void guide.detect())}>
        {detecting ? GUIDE_COPY.detecting : GUIDE_COPY.detect}
      </WideButton>
      <Note>{GUIDE_COPY.hint}</Note>
      <Options<Kind>
        aria-label={GUIDE_COPY.kind} value={kind} onChange={setKind}
        options={[{ value: 'secoes', label: GUIDE_COPY.sections }, { value: 'dinamicas', label: GUIDE_COPY.dynamics }]}
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-1.5">
        {options.map((o) => <CueChip key={o.file} option={o} onAdd={(x) => paid(() => guide.add(x))} />)}
      </div>
      {kind === 'secoes' && (
        <div className="flex">
          <TextButton aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? GUIDE_COPY.showCommon : GUIDE_COPY.showAll(GUIDE_SECTIONS.length)}</TextButton>
        </div>
      )}
      <hr className="my-0.5 w-full border-t border-ps-line" />
      <Group>
        <Row>
          <span className="ps-label" aria-live="polite">{GUIDE_COPY.list(total)}</span>
          {total > 0 && <TextButton onClick={guide.clear}>{GUIDE_COPY.clear}</TextButton>}
        </Row>
        {total === 0 ? <Note>{GUIDE_COPY.none}</Note> : (
          <ul aria-label={GUIDE_COPY.list(total)} className="flex flex-col gap-2">
            {guide.cues.map((cue) => <CueRow key={cue.id} cue={cue} onGo={(t) => tracks.engine.seek(t)} onTime={guide.setTime} onRemove={guide.remove} />)}
          </ul>
        )}
      </Group>
    </PanelFrame>
  )
}
