import { useEffect, useRef } from 'react'
import type { FollowerState } from '../../hooks/useLiveSync'
import { useTwoTapConfirm } from '../../hooks/useTwoTapConfirm'
import { cx } from '../ui'
import { songLabel } from './format'

export interface SetlistViewProps {
  state: Pick<FollowerState, 'setlist' | 'setlistKeys' | 'activeIndex' | 'controlEnabled' | 'isPlaying'>
  onSelect(index: number): void
}

/** Só leitura: linhas de uma lista, sem fundo nem anel, pra ninguém achar que é botão. */
const READ = 'flex items-center gap-3 border-b border-ps-line px-1 py-3 last:border-b-0'
/** Quem controla: cada música é um botão do palco. */
const PLAY =
  'flex min-h-14 w-full items-center gap-3 rounded-ps-lg px-3 py-2 text-left transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'
const PLAY_IDLE = 'bg-ps-s1 inset-ring inset-ring-ps-line'
const PLAY_ON = 'bg-ps-or-soft inset-ring inset-ring-ps-or-line'
/** Tocando, depois do primeiro toque: o âmbar das ações de dois toques do palco. */
const PLAY_ARMED = 'bg-ps-alert-soft inset-ring inset-ring-ps-alert-line'

/**
 * REPERTÓRIO: o número, o nome e o tom em que cada música toca, com a atual em laranja. Todo mundo vê;
 * só quem o computador liberou troca de música: parado, com um toque; tocando, com dois (a regra do
 * palco pra tudo que mexe no que está tocando), porque a lista fica aberta na mão do músico.
 */
export function SetlistView({ state, onSelect }: SetlistViewProps) {
  const { setlist, setlistKeys, activeIndex, controlEnabled, isPlaying } = state
  const { armedId, press } = useTwoTapConfirm((id) => onSelect(Number(id)), { resetKey: `${activeIndex}:${isPlaying}:${controlEnabled}` })
  const listRef = useRef<HTMLOListElement>(null)
  // A atual fica à vista ao abrir e quando a música troca; já estando, a lista não anda na mão de quem lê.
  useEffect(() => {
    listRef.current?.children[activeIndex]?.scrollIntoView?.({ block: 'nearest' })
  }, [activeIndex])

  return (
    <div className="h-full scroll-py-3 overflow-y-auto overscroll-contain px-ps-gutter py-3.5">
      <p className="ps-label mx-auto max-w-3xl pb-2.5 leading-none">
        {setlist.length === 1 ? '1 música' : `${setlist.length} músicas`}{controlEnabled && (isPlaying ? ' · toque 2 vezes pra trocar' : ' · toque pra trocar')}
      </p>
      <ol ref={listRef} className={cx('mx-auto flex w-full max-w-3xl flex-col', controlEnabled && 'gap-1.5')}>
        {setlist.map((name, i) => {
          const active = i === activeIndex
          const { title, artist } = songLabel(name)
          const key = setlistKeys[i] ?? null
          const armed = armedId === String(i)
          const row = (
            <>
              <span className={cx('ps-num shrink-0 text-right text-ps-md leading-none font-bold', setlist.length > 9 ? 'w-6' : 'w-3', active ? 'text-ps-or' : 'text-ps-mut')}>{i + 1}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cx('text-[18px] leading-tight break-words', active ? 'font-extrabold text-ps-or' : 'font-semibold text-ps-bone')}>{title}</span>
                {artist && <span className="text-ps-base leading-tight break-words text-ps-mut">{artist}</span>}
              </span>
              {/* Quem controla: a coluna tem sempre a largura do "TROCAR?", então a pergunta não empurra o nome. */}
              {armed
                ? <span className="w-[4.25rem] shrink-0 text-right text-ps-sm leading-none font-extrabold tracking-[0.06em] text-ps-alert">TROCAR?</span>
                : (key || controlEnabled) && <span className={cx('shrink-0 text-right text-[19px] leading-none font-extrabold', controlEnabled ? 'w-[4.25rem]' : 'min-w-9', active ? 'text-ps-or' : 'text-ps-bone')}>{key}</span>}
            </>
          )
          return (
            <li key={i} aria-current={active ? 'true' : undefined} className={controlEnabled ? undefined : READ}>
              {controlEnabled ? (
                <button
                  type="button" aria-label={armed ? `Toque de novo pra trocar para ${title}` : undefined}
                  onClick={() => { if (isPlaying) press(String(i)); else onSelect(i) }}
                  // Tecla segurada repete o clique: só o primeiro vale (o segundo toque é uma decisão nova).
                  onKeyDown={(e) => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault() }}
                  className={cx(PLAY, armed ? PLAY_ARMED : active ? PLAY_ON : PLAY_IDLE)}
                >
                  {row}
                </button>
              ) : row}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
