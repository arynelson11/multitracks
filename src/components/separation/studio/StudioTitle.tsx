import { useRef } from 'react'
import { Loader2 } from 'lucide-react'
import type { SaveState } from '../../../hooks/separation/useSeparationSave'
import { cx } from '../../ui'
import { Icon } from '../../stage/icons'
import { useFit } from './fit'
import { DESK_COPY } from './studioCopy'

export interface StudioTitleProps { songName: string; artist: string; save: SaveState; onSave(): void }

/** Passos do nome comprido: uma linha grande, duas menores, duas pequenas e três no mínimo. */
const STEPS = 3

const NAME =
  'overflow-hidden font-extrabold tracking-[-0.01em] text-ps-bone [overflow-wrap:anywhere] ' +
  'group-data-[fit=0]/title:text-[16px] group-data-[fit=0]/title:leading-[1.2] group-data-[fit=0]/title:whitespace-nowrap ' +
  'group-data-[fit=1]/title:max-h-[2.3em] group-data-[fit=1]/title:text-[14px] group-data-[fit=1]/title:leading-[1.15] ' +
  'group-data-[fit=2]/title:max-h-[2.3em] group-data-[fit=2]/title:text-[12px] group-data-[fit=2]/title:leading-[1.15] ' +
  'group-data-[fit=3]/title:line-clamp-3 group-data-[fit=3]/title:text-ps-sm group-data-[fit=3]/title:leading-[1.1]'
const ARTIST = 'min-w-0 overflow-hidden whitespace-nowrap group-data-[fit=3]/title:text-ellipsis'
const SAVE =
  'relative -my-3.5 inline-flex min-h-ps-touch min-w-ps-touch shrink-0 items-center gap-1 rounded-ps-sm text-left leading-tight focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ps-or'

/**
 * O nome da música, o artista e o estado da gravação. Tudo grava sozinho; tocar no estado grava na hora, e
 * é por ele que se tenta de novo quando não gravou.
 */
export function StudioTitle({ songName, artist, save, onSave }: StudioTitleProps) {
  const root = useRef<HTMLDivElement>(null)
  const failed = save === 'falhou'
  useFit(root, STEPS, `${songName}|${artist}|${save}`)
  return (
    <div ref={root} className="group/title min-w-0 flex-1 border-l border-ps-line pl-3.5 max-[1440px]:border-l-0 max-[1440px]:pl-1">
      <h1 data-fit-text="" data-studio-song="" title={songName} className={NAME}>{songName}</h1>
      <div className={cx('flex items-center gap-2.5 text-[12px] leading-[1.45] text-ps-mut', !failed && 'short:hidden')}>
        {artist && <span data-fit-text="" data-studio-artist="" title={artist} className={cx(ARTIST, failed && 'max-[1440px]:hidden')}>{artist}</span>}
        <button
          type="button" data-save-state={save} onClick={onSave} aria-busy={save === 'salvando' || undefined}
          title={failed ? DESK_COPY.saveFailed : save === 'salvando' ? DESK_COPY.savingTitle : DESK_COPY.savedTitle}
          className={cx(SAVE, failed ? 'shrink text-ps-alert' : save === 'salvo' ? 'text-ps-moss-hi' : 'text-ps-mut')}
        >
          {save === 'salvo' && <Icon name="check" className="size-3 [stroke-width:3]" />}
          {save === 'salvando' && <Loader2 aria-hidden="true" className="size-3 animate-spin motion-reduce:animate-none" />}
          {failed ? DESK_COPY.saveFailed : save === 'salvando' ? DESK_COPY.saving : DESK_COPY.saved}
        </button>
      </div>
      {/* Só a falha é anunciada: o "Salvo" muda a cada ajuste e viraria ruído no leitor de tela. */}
      <span role="status" className="sr-only">{failed ? DESK_COPY.saveFailed : ''}</span>
    </div>
  )
}
