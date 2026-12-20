import { useEffect, useId, useRef, useState } from 'react'
import { formatBpm } from '../../../lib/beatGrid'
import { transposeKeyName } from '../../../lib/keyNames'
import { sanitizeSemitones } from '../../../lib/pitchRules'
import { GRID_WARNING_TEXT } from '../../../lib/stageContracts'
import type { StageActions, StageView } from '../../../lib/stageContracts'
import { FitText } from '../../follower/FitText'
import { Panel, cx } from '../../ui'
import { Icon } from '../icons'
import { KeyGrid } from '../KeyGrid'
import { KeyName } from '../KeyName'
import { shiftText } from '../keyText'
import { usePanelDismiss } from '../panelDismiss'
import { shownBpm } from '../shownBpm'

export interface PocketSongProps {
  view: Pick<StageView, 'song' | 'grid' | 'gridWarning'>
  actions: Pick<StageActions, 'changePitch' | 'setOriginalKey'>
  /** A próxima música do repertório na linha de baixo: onde há largura (no celular ela fica em SEÇÕES). */
  next: boolean
  /** Celular deitado: a linha dela é dividida com a barra, e o nome comprido desce mais um tamanho antes de virar mais linhas. */
  squeeze?: boolean
  className?: string
}

const NAME_PX = [17, 15, 13.5, 12] as const
const NAME_SQUEEZE_PX = [17, 15, 13.5, 12, 10.5] as const
const STEP =
  'grid size-11 shrink-0 place-items-center text-ps-bone transition-colors duration-150 active:bg-ps-s3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or disabled:pointer-events-none disabled:opacity-35'

/** A música de agora: nome, lugar no repertório, BPM e compasso, e o TOM com − e + e a grade dos 12 tons. */
export function PocketSong({ view, actions, next, squeeze = false, className }: PocketSongProps) {
  const { song, grid, gridWarning } = view
  const bpm = shownBpm(grid, song?.bpm ?? null)
  const signature = grid?.signature ?? song?.signature ?? null
  const facts = song ? [`${song.position} de ${song.total}`, bpm !== null ? `${formatBpm(bpm)} BPM` : '', signature ?? ''].filter(Boolean) : []
  return (
    <section data-pocket-song="" aria-label="Música atual" className={cx('relative flex min-w-0 items-center gap-3', className)}>
      {song?.coverImage && <img src={song.coverImage} alt="" className="hidden size-11 shrink-0 rounded-ps-sm object-cover inset-ring inset-ring-ps-line sm:block short:hidden" />}
      <div className="flex min-h-ps-touch min-w-0 flex-1 flex-col justify-center gap-[3px]">
        <FitText text={song?.name ?? 'Nenhuma música no repertório'} sizes={squeeze ? NAME_SQUEEZE_PX : NAME_PX} data-song-name="" className={cx('w-full leading-[1.12] font-bold tracking-[-0.01em]', song ? 'text-ps-bone' : 'text-ps-mut')} />
        {facts.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-2.5 text-ps-sm leading-tight text-ps-mut">
            <span className="ps-num max-[349px]:text-ps-micro short:max-[739px]:text-ps-micro">{facts.join(' · ')}</span>
            {gridWarning && <span title={GRID_WARNING_TEXT[gridWarning].title} className="font-bold text-ps-alert">{GRID_WARNING_TEXT[gridWarning].label}</span>}
            {next && song?.nextName && (
              <span data-pocket-next=""><small className="mr-1.5 text-ps-micro font-extrabold tracking-[0.12em]">A SEGUIR</small><span className="text-ps-bone/85">{song.nextName}</span></span>
            )}
          </span>
        )}
      </div>
      {song && <PocketKey originalKey={song.originalKey} pitch={song.pitch} onChangePitch={actions.changePitch} onSetOriginalKey={actions.setOriginalKey} />}
    </section>
  )
}

interface PocketKeyProps { originalKey: string | null; pitch: number; onChangePitch(semitones: number): void; onSetOriginalKey(key: string | null): void }

/** O TOM que o palco toca, com − e +; tocar nele abre a grade da mesa (KeyGrid). */
function PocketKey({ originalKey, pitch, onChangePitch, onSetOriginalKey }: PocketKeyProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  usePanelDismiss(open, () => setOpen(false), panel)
  // Toque fora fecha, como na mesa.
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (e.target instanceof Node && !root.current?.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [open])

  const shift = sanitizeSemitones(Math.round(pitch))
  const current = transposeKeyName(originalKey, shift)
  const original = transposeKeyName(originalKey, 0)
  return (
    <div ref={root} data-tour="tom" className="shrink-0">
      <div className="flex items-center overflow-hidden rounded-ps-lg bg-ps-s2 inset-ring inset-ring-ps-line">
        <button type="button" title="Descer meio tom" aria-label="Descer meio tom" onClick={() => onChangePitch(sanitizeSemitones(pitch - 1))} className={STEP}><Icon name="minus" className="size-[18px]" /></button>
        <button
          type="button" data-tom="" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}
          aria-label={current ? `Tom atual ${current}${shift !== 0 ? `, original ${original}` : ''}. Escolher o tom` : 'Tom original desconhecido. Escolher o tom'}
          className="flex h-11 min-w-[52px] flex-col items-center justify-center gap-[3px] px-1 active:bg-ps-s3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or"
        >
          <span className="flex items-center gap-1 text-ps-micro leading-none font-bold tracking-[0.12em] text-ps-mut">
            TOM{current && shift !== 0 && <span className="ps-num font-extrabold tracking-normal text-ps-or">{shiftText(shift)}</span>}
          </span>
          <b className="text-[22px] leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap text-ps-bone">{current ? <KeyName name={current} /> : shiftText(shift) || '?'}</b>
        </button>
        <button type="button" title="Subir meio tom" aria-label="Subir meio tom" onClick={() => onChangePitch(sanitizeSemitones(pitch + 1))} className={STEP}><Icon name="plus" className="size-[18px]" /></button>
      </div>
      {open && (
        <div ref={panel} id={id} role="dialog" aria-label="Escolher tom" tabIndex={-1} className="absolute top-full right-2 z-40 mt-1.5 w-max max-w-[calc(100vw-16px)] outline-none">
          <Panel variant="pop" className="p-3 max-[340px]:p-2">
            <KeyGrid originalKey={originalKey} pitch={pitch} onChangePitch={onChangePitch} onSetOriginalKey={onSetOriginalKey} onDone={() => setOpen(false)} />
          </Panel>
        </div>
      )}
    </div>
  )
}
