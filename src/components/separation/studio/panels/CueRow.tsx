import { useState } from 'react'
import { FAMILY_COLOR } from '../../../../lib/channelNames'
import { clockText, isSectionCue } from '../../../../lib/separation/timeline'
import { sectionColor } from '../../../../lib/separation/tracks'
import type { VoiceCue } from '../../../../lib/separation/voiceGuide'
import { Icon } from '../../../stage/icons'
import { GUIDE_COPY } from '../../toolsCopy'
import { cueTimeText } from './cueTime'

const FOCUS = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or'

/** O tempo da marcação. Vale ao sair do campo; sem mudança, ou com o que não é tempo, fica como estava. */
function CueTime({ cue, onTime }: { cue: VoiceCue; onTime(id: string, text: string): void }) {
  const shown = clockText(cue.time, false)
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    const text = draft === null || draft.trim() === shown ? null : cueTimeText(draft)
    setDraft(null)
    if (text !== null) onTime(cue.id, text)
  }
  // O alvo tem 44 px; a caixa que se vê, 32, é o fundo atrás dele (e leva o anel de foco). No toque a
  // letra vai a 16 px: com menos, o iPhone dá zoom na página.
  return (
    <span className="relative isolate inline-flex h-ps-touch w-[54px] shrink-0 pointer-coarse:w-16">
      <input
        type="text" inputMode="numeric" autoComplete="off" aria-label={GUIDE_COPY.time(cue.label)} title={GUIDE_COPY.timeTitle}
        value={draft ?? shown} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        className="peer ps-num relative z-10 size-full bg-transparent text-center text-[12.5px] font-medium text-ps-bone outline-none pointer-coarse:text-ps-md"
      />
      <span aria-hidden="true" className="absolute inset-x-0 inset-y-1.5 rounded-ps-sm bg-ps-ink-0/50 transition-colors duration-150 peer-hover:bg-ps-ink-0 peer-focus:outline-2 peer-focus:outline-offset-2 peer-focus:outline-ps-or" />
    </span>
  )
}

export interface CueRowProps {
  cue: VoiceCue
  onGo(time: number): void
  onTime(id: string, text: string): void
  onRemove(id: string): void
}

/** Uma marcação na lista: a cor, o nome (tocar vai pro ponto da música), o tempo e tirar. */
export function CueRow({ cue, onGo, onTime, onRemove }: CueRowProps) {
  return (
    <li data-cue-row={cue.id} className="flex min-h-ps-touch items-center gap-2 rounded-ps-md bg-ps-s1 pl-2.5 inset-ring inset-ring-ps-line">
      <span aria-hidden="true" data-cue-dot="" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: isSectionCue(cue) ? sectionColor(cue.label) : FAMILY_COLOR.guia }} />
      <button
        type="button" aria-label={GUIDE_COPY.goTo(cue.label)} title={GUIDE_COPY.goTo(cue.label)} onClick={() => onGo(cue.time)}
        className={`-ml-1 min-h-ps-touch min-w-0 flex-1 rounded-ps-sm px-1 text-left leading-snug font-bold break-words ${FOCUS}`}
      >
        {cue.label}
      </button>
      <CueTime cue={cue} onTime={onTime} />
      <button
        type="button" aria-label={GUIDE_COPY.remove(cue.label)} title={GUIDE_COPY.remove(cue.label)} onClick={() => onRemove(cue.id)}
        className={`inline-flex size-ps-touch shrink-0 items-center justify-center rounded-ps-md text-ps-mut transition-colors duration-150 hover:bg-ps-s2 hover:text-ps-bone ${FOCUS}`}
      >
        <Icon name="x" />
      </button>
    </li>
  )
}
