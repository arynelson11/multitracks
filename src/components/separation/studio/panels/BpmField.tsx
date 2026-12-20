import { useState, type RefObject } from 'react'
import { BPM_COPY, withComma } from '../../toolsCopy'
import { StepButton } from './parts'

export interface BpmFieldProps {
  bpm: string
  /** Falso: ainda não há BPM de verdade (na separação, "120" guardado quer dizer sem valor), e o campo fica vazio. */
  known: boolean
  fieldRef: RefObject<HTMLInputElement | null>
  onCommit(text: string): void
  onStep(d: 1 | -1): void
}

/** O BPM grande, com menos e mais dos lados. O digitado vale ao sair do campo ou no Enter; o que não é número não mexe no que estava. */
export function BpmField({ bpm, known, fieldRef, onCommit, onStep }: BpmFieldProps) {
  const shown = known ? withComma(bpm) : ''
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    const text = draft?.trim() ?? shown
    setDraft(null)
    if (text !== shown && Number.isFinite(parseFloat(text.replace(',', '.')))) onCommit(text)
  }
  return (
    <div className="flex items-center gap-2 rounded-ps-xl bg-ps-well p-2 inset-ring inset-ring-ps-line">
      <StepButton big icon="minus" label={BPM_COPY.minus} onClick={() => onStep(-1)} />
      <input
        ref={fieldRef} type="text" inputMode="decimal" autoComplete="off" aria-label={BPM_COPY.field} placeholder="--"
        value={draft ?? shown} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className="ps-num h-12 w-[60px] min-w-0 flex-1 rounded-ps-md bg-transparent text-center text-[30px] leading-none font-extrabold text-ps-bone outline-none placeholder:text-ps-dim focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or"
      />
      <StepButton big icon="plus" label={BPM_COPY.plus} onClick={() => onStep(1)} />
    </div>
  )
}
