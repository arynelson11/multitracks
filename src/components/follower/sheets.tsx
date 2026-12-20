import { useEffect, useState } from 'react'
import type { FollowerState } from '../../hooks/useLiveSync'
import { FADER_MAX_GAIN, dbText } from '../../lib/faderScale'
import { KEY_NAMES, keyIndex } from '../../lib/keyNames'
import { Slider, cx } from '../ui'
import { FollowerSheet } from './FollowerSheet'
import { playedKey } from './format'
import type { SendCommand } from './types'

/** Quanto o valor do dedo vale depois do último movimento: o estado do computador volta em até 300 ms. */
const DRAFT_MS = 700

/**
 * Volume que o dedo está mexendo. Quem manda é o computador (o valor volta no estado dele, com o atraso
 * da rede); enquanto isso o controle segue o dedo, em vez de voltar pro valor antigo a cada movimento.
 */
function RemoteSlider({ label, name, value, max, text, zero = false, onSend }: { label: string; name: string; value: number; max: number; text(v: number): string; zero?: boolean; onSend(v: number): void }) {
  const [draft, setDraft] = useState<number | null>(null)
  useEffect(() => {
    if (draft === null) return
    const id = setTimeout(() => setDraft(null), DRAFT_MS)
    return () => clearTimeout(id)
  }, [draft])
  const shown = draft ?? value
  return (
    <div className="min-w-0">
      <div aria-hidden="true" className="flex items-baseline justify-between gap-3 pt-1">
        <span className="min-w-0 text-[15px] leading-tight font-semibold break-words text-ps-bone">{label}</span>
        <span className="ps-num shrink-0 text-ps-base leading-none text-ps-mut">{text(shown)}</span>
      </div>
      <div className="relative -mt-0.5 -mb-1.5">
        {/* Marca de 0 dB (metade do curso: o topo é +6 dB, o dobro do ganho), como no fader do palco. */}
        {zero && <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 h-4 w-px -translate-1/2 bg-ps-line-3" />}
        <Slider
          label={name} hideLabel min={0} max={max} step={0.01} value={shown} valueText={text(shown)}
          onChange={(v) => { setDraft(v); onSend(v) }} className="relative"
        />
      </div>
    </div>
  )
}

const MS = 'grid size-11 shrink-0 place-items-center rounded-ps-md text-ps-base font-extrabold select-none transition-[background-color,box-shadow,color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'
const MS_OFF = 'bg-ps-s2 text-ps-mut inset-ring inset-ring-ps-line'
const M_ON = 'bg-ps-mute text-ps-ink shadow-[0_0_12px_color-mix(in_srgb,var(--color-ps-mute)_45%,transparent)]'
const S_ON = 'bg-ps-solo text-ps-ink shadow-[0_0_12px_color-mix(in_srgb,var(--color-ps-solo)_40%,transparent)]'

/** MIXER da banda: volume, M e S de cada canal, com o nome organizado do palco e o mesmo teto do fader (+6 dB). */
export function MixerSheet({ channels, sendCommand, onClose }: { channels: FollowerState['channels']; sendCommand: SendCommand; onClose(): void }) {
  return (
    <FollowerSheet title="Mixer" onClose={onClose}>
      <ul className="grid gap-2 short:grid-cols-2">
        {channels.map((ch) => (
          <li key={ch.id} className="flex items-center gap-2 rounded-ps-lg bg-ps-s1 py-2 pr-2 pl-3 inset-ring inset-ring-ps-line">
            <div className={cx('min-w-0 flex-1', ch.muted && 'opacity-55')}>
              <RemoteSlider label={ch.name} name={`Volume de ${ch.name}`} value={ch.volume} max={FADER_MAX_GAIN} text={dbText} zero onSend={(value) => sendCommand('set-volume', { id: ch.id, value })} />
            </div>
            <button type="button" aria-label={`Mudo em ${ch.name}`} aria-pressed={ch.muted} onClick={() => sendCommand('toggle-mute', { id: ch.id })} className={cx(MS, ch.muted ? M_ON : MS_OFF)}>M</button>
            <button type="button" aria-label={`Solo em ${ch.name}`} aria-pressed={ch.soloed} onClick={() => sendCommand('toggle-solo', { id: ch.id })} className={cx(MS, ch.soloed ? S_ON : MS_OFF)}>S</button>
          </li>
        ))}
      </ul>
    </FollowerSheet>
  )
}

const PAD = 'relative grid min-h-16 place-items-center rounded-ps-lg text-[24px] leading-none font-extrabold select-none transition-[background-color,transform] duration-100 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or short:min-h-14'
const PAD_OFF = 'bg-ps-s2 text-ps-bone inset-ring inset-ring-ps-line'
const PAD_ON = 'bg-ps-or text-ps-on-or shadow-[0_0_18px_color-mix(in_srgb,var(--color-ps-or)_35%,transparent)]'

/** PADS da banda: os 12 tons, com o tom em que a música toca marcado, e o volume. */
export function PadsSheet({ state, sendCommand, onClose }: { state: Pick<FollowerState, 'activePad' | 'padVolume' | 'originalKey' | 'pitch'>; sendCommand: SendCommand; onClose(): void }) {
  const songKey = keyIndex(playedKey(state.originalKey, state.pitch).key)
  return (
    <FollowerSheet
      title="Pads" onClose={onClose}
      footer={<RemoteSlider label="Volume dos pads" name="Volume dos pads" value={state.padVolume} max={1} text={(v) => `${Math.round(v * 100)}%`} onSend={(value) => sendCommand('set-pad-volume', { value })} />}
    >
      <div className="grid grid-cols-3 gap-2.5 short:h-full short:auto-rows-fr short:grid-cols-6">
        {KEY_NAMES.map((note, i) => {
          const on = state.activePad === note
          return (
            <button
              key={note} type="button" aria-pressed={on} aria-label={i === songKey ? `Pad ${note}, tom da música` : `Pad ${note}`}
              onClick={() => sendCommand('play-pad', { id: note })} className={cx(PAD, on ? PAD_ON : PAD_OFF)}
            >
              {note}
              {i === songKey && <small aria-hidden="true" className={cx('absolute top-2 right-2 text-ps-micro leading-none font-extrabold tracking-[0.08em]', on ? 'text-ps-on-or' : 'text-ps-or')}>TOM</small>}
            </button>
          )
        })}
      </div>
    </FollowerSheet>
  )
}
