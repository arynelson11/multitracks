import { useRef } from 'react'
import { Loader2 } from 'lucide-react'
import type { SaveState } from '../../../hooks/separation/useSeparationSave'
import { cx } from '../../ui'
import { Icon } from '../../stage/icons'
import { useFit } from './fit'
import { DESK_COPY } from './studioCopy'

export interface StudioTitleProps { songName: string; artist: string; save: SaveState; onSave(): void }

/** Passos do nome comprido: uma linha grande, duas menores, duas pequenas, três no mínimo e, por fim, as linhas que ele precisar (a barra cresce; com mais de seis, corta). */
const NAME_STEPS = 4
/** Do artista: menor, menor ainda em duas linhas e, sem lugar nenhum, some (está em Minhas separações). */
const ARTIST_STEPS = 3

const NAME =
  'overflow-hidden font-extrabold tracking-[-0.01em] text-ps-bone [overflow-wrap:anywhere] ' +
  'group-data-[fit=0]/name:text-[16px] group-data-[fit=0]/name:leading-[1.2] group-data-[fit=0]/name:whitespace-nowrap ' +
  'group-data-[fit=1]/name:max-h-[2.3em] group-data-[fit=1]/name:text-[14px] group-data-[fit=1]/name:leading-[1.15] ' +
  'group-data-[fit=2]/name:max-h-[2.3em] group-data-[fit=2]/name:text-[12px] group-data-[fit=2]/name:leading-[1.15] ' +
  'group-data-[fit=3]/name:max-h-[3.4em] group-data-[fit=3]/name:text-ps-sm group-data-[fit=3]/name:leading-[1.12] ' +
  'group-data-[fit=4]/name:line-clamp-6 group-data-[fit=4]/name:text-ps-sm group-data-[fit=4]/name:leading-[1.12]'
const ARTIST =
  'min-w-0 overflow-hidden whitespace-nowrap group-data-[fit=1]/artist:text-ps-sm group-data-[fit=3]/artist:hidden ' +
  'group-data-[fit=2]/artist:max-h-[2.3em] group-data-[fit=2]/artist:text-ps-micro group-data-[fit=2]/artist:leading-[1.15] group-data-[fit=2]/artist:whitespace-normal'
const SAVE =
  'relative -mx-1 inline-flex min-h-ps-touch min-w-ps-touch items-center gap-1 rounded-ps-sm px-1 text-left leading-tight focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ps-or'

/**
 * O nome da música, o artista e o estado da gravação. Tudo grava sozinho; tocar no estado grava na hora, e
 * é por ele que se tenta de novo quando não gravou.
 */
export function StudioTitle({ songName, artist, save, onSave }: StudioTitleProps) {
  const name = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLDivElement>(null)
  const failed = save === 'falhou'
  useFit(name, NAME_STEPS, songName)
  useFit(line, ARTIST_STEPS, `${artist}|${save}`)
  return (
    <div className="min-w-0 flex-1 border-l border-ps-line pl-3.5 max-[1440px]:border-l-0 max-[1440px]:pl-1">
      <div ref={name} className="group/name"><h1 data-fit-text="" data-studio-song="" title={songName} className={NAME}>{songName}</h1></div>
      <div ref={line} className={cx('group/artist flex items-center gap-2.5 text-[12px] leading-[1.45] text-ps-mut', !failed && 'short:hidden')}>
        {artist && <span data-fit-text="" data-studio-artist="" title={artist} className={cx(ARTIST, failed && 'max-[1440px]:hidden')}>{artist}</span>}
        <button
          type="button" data-save-state={save} onClick={onSave} aria-busy={save === 'salvando' || undefined}
          title={failed ? DESK_COPY.saveFailed : save === 'salvando' ? DESK_COPY.savingTitle : DESK_COPY.savedTitle}
          className={cx(SAVE, failed ? '-my-1.5 text-ps-alert' : cx('-my-3.5 shrink-0', save === 'salvo' ? 'text-ps-moss-hi' : 'text-ps-mut'))}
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
