import { useRef, useState } from 'react'
import type React from 'react'
import type { SavedSeparation } from '../../hooks/useSeparationLibrary'
import { AUDIO_FILE_ACCEPT } from '../../lib/uploadContentType'
import { PlayMark } from '../brand/PlayMark'
import { Icon } from '../stage/icons'
import { TwoTapTrashButton } from '../stage/TwoTapTrashButton'
import { Button } from '../ui'
import { acceptsFile } from '../ui/fileAccept'
import { SeparationThumb } from './SeparationThumb'
import { HOME_COPY, savedCount, separationDate, separationMusic, trackCount } from './separatorCopy'

export interface SeparatorHomeProps {
  separations: readonly SavedSeparation[]
  loading: boolean
  onBack(): void
  onPickFile(file: File): void
  onOpen(sep: SavedSeparation): void
  onDelete(id: string): void
  /** O GuidedTour, quando é a primeira vez. */
  tour?: React.ReactNode
  /** Frase de erro no topo (falha no processamento, arquivo que não é áudio). */
  notice?: React.ReactNode
  /** Só veio arquivo que não é de áudio (escolhido ou solto, sep-2 M7). */
  onReject?(): void
}

// O cartão inteiro é o botão. O anel fica por cima da miniatura, que é opaca.
const CARD =
  "relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-ps-2xl bg-ps-s1 text-left after:pointer-events-none after:absolute after:inset-0 after:rounded-ps-2xl after:inset-ring after:inset-ring-ps-line after:transition-shadow after:duration-150 after:content-[''] hover:after:inset-ring-ps-line-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or"
// A lixeira aparece com o mouse por cima, com o foco dentro e armada; no toque, sempre.
const TRASH =
  'absolute top-2.5 right-2.5 rounded-ps-pill bg-ps-ink-0/85 opacity-0 transition-opacity duration-150 group-hover/card:opacity-100 focus-within:opacity-100 has-[[data-armed=true]]:opacity-100 pointer-coarse:opacity-100'

function SeparationCard({ sep, onOpen, onDelete }: { sep: SavedSeparation; onOpen(): void; onDelete(): void }) {
  const name = sep.songName || HOME_COPY.untitled
  const music = separationMusic(sep)
  return (
    <li className="group/card relative min-w-0">
      <button type="button" data-separation-id={sep.id} onClick={onOpen} className={CARD}>
        <SeparationThumb stems={sep.stems} />
        <span className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5 px-4 pt-3 pb-3.5">
          <span className="min-w-0 flex-1 basis-40">
            <span className="block text-ps-md leading-snug font-bold break-words text-ps-bone">{name}</span>{' '}
            {sep.artist && <span className="block text-ps-base leading-snug break-words text-ps-mut">{sep.artist}</span>}{' '}
          </span>
          <span className="ps-num ml-auto shrink-0 text-right text-ps-sm leading-relaxed text-ps-mut">
            {music && <span className="block">{music}</span>}{' '}
            <span className="block">{trackCount(sep.stems.length)}, {separationDate(sep.createdAt)}</span>
          </span>
        </span>
      </button>
      <span className={TRASH}>
        <TwoTapTrashButton label={`Excluir ${name}`} confirmLabel={`Toque de novo para excluir ${name}`} armedText="Excluir?" onConfirm={onDelete} />
      </span>
    </li>
  )
}

/** "Minhas separações": separar uma música nova (pelo botão ou soltando o arquivo em qualquer lugar) e as já feitas, em cartões. */
export function SeparatorHome({ separations, loading, onBack, onPickFile, onOpen, onDelete, tour, notice, onReject }: SeparatorHomeProps) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const take = (files: FileList | null | undefined) => {
    const list = Array.from(files ?? [])
    const audio = list.find((f) => acceptsFile(AUDIO_FILE_ACCEPT, f))
    if (audio) onPickFile(audio)
    else if (list.length > 0) onReject?.()
  }
  return (
    <div
      data-separator-home
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-ps-ink font-ps-sans text-ps-bone"
      // Segura sempre o arrastar e o soltar: sem isso, no app de computador o arquivo solto abre na janela.
      onDragOver={(e) => { e.preventDefault(); if (!over && Array.from(e.dataTransfer?.types ?? []).includes('Files')) setOver(true) }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files) }}
    >
      {tour}
      <header className="flex shrink-0 items-center gap-1 border-b border-ps-line bg-ps-ink-0 px-ps-gutter py-1">
        <Button tone="ghost" className="-ml-ps-pad-x" icon={<Icon name="chl" />} onClick={onBack}>{HOME_COPY.back}</Button>
        <span className="flex min-w-0 items-center gap-2">
          <PlayMark size="sm" />
          <span className="truncate text-ps-base font-bold text-ps-bone">{HOME_COPY.area}</span>
        </span>
      </header>
      <div data-separator-scroll="" className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 px-ps-gutter pt-9 pb-16 short:pt-5">
          {notice}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 id="sep-biblioteca-titulo" className="text-3xl leading-tight font-extrabold tracking-tight text-ps-bone">{HOME_COPY.title}</h1>
                {!loading && <span className="ps-num text-ps-sm text-ps-mut">{savedCount(separations.length)}</span>}
              </div>
              <p className="mt-1 text-ps-base leading-snug text-ps-mut">{HOME_COPY.formats}<span className="pointer-coarse:hidden">{HOME_COPY.dropHint}</span></p>
            </div>
            <div data-tour="sep-upload">
              <Button tone="primary" icon={<Icon name="plus" />} onClick={() => input.current?.click()}>{HOME_COPY.upload}</Button>
              <input
                ref={input} type="file" hidden tabIndex={-1} accept={AUDIO_FILE_ACCEPT}
                onChange={(e) => {
                  take(e.target.files)
                  // Limpa pra poder escolher o mesmo arquivo de novo.
                  e.target.value = ''
                }}
              />
            </div>
          </div>

          <section data-tour="sep-biblioteca" aria-labelledby="sep-biblioteca-titulo">
            {loading ? (
              <p role="status" className="py-12 text-center text-ps-base text-ps-mut">{HOME_COPY.loading}</p>
            ) : separations.length === 0 ? (
              <div className="flex flex-col items-center gap-1 rounded-ps-2xl border border-dashed border-ps-line-2 px-ps-gutter py-12 text-center">
                <p className="text-ps-md font-bold text-ps-bone">{HOME_COPY.emptyTitle}</p>
                <p className="text-ps-base text-ps-mut">{HOME_COPY.emptyBody}</p>
              </div>
            ) : (
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,400px),1fr))] gap-4">
                {separations.map((sep) => <SeparationCard key={sep.id} sep={sep} onOpen={() => onOpen(sep)} onDelete={() => onDelete(sep.id)} />)}
              </ul>
            )}
          </section>
        </div>
      </div>
      {over && (
        <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-ps-2xl border-2 border-dashed border-ps-or bg-ps-ink-0/85">
          <p className="px-ps-gutter text-center text-ps-lg font-extrabold text-ps-bone">{HOME_COPY.drop}</p>
        </div>
      )}
    </div>
  )
}
