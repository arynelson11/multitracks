import { Fragment, useState } from 'react'
import type { ReactNode } from 'react'
import { KEY_NAMES, keyIndex, transposeKeyName } from '../../lib/keyNames'
import { sanitizeSemitones, semitonesBetweenKeys } from '../../lib/pitchRules'
import { cx } from '../ui'
import { KeyName } from './KeyName'
import { shiftText } from './keyText'

export interface KeyGridProps {
  originalKey: string | null; pitch: number
  onChangePitch(semitones: number): void
  /** Grava o tom original da música (um dos 12 tons) ou, com nulo, "Redefinir detecção de tom": a ação do palco antigo. */
  onSetOriginalKey(key: string | null): void
  /** A pessoa escolheu: quem abriu a grade fecha ela. */
  onDone(): void
}

/** Sem tom original, a grade escolhe em semitons, na mesma distância que a grade de tons dá (caminho mais curto). */
const SEMITONE_STEPS: readonly number[] = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6]
const SEMITONE_NOTE = 'Sem tom original: escolha em semitons'
const DEFINE_NOTE = 'Toque no tom original da música'
const semitoneLabel = (n: number): string => `${n === 0 ? '0' : shiftText(n)} ${Math.abs(n) === 1 ? 'semitom' : 'semitons'}${n === 0 ? ', original' : ''}`

// v5 .kp-g button: 50 px de altura; a largura vem do texto (a coluna mais larga manda nas 6), com 6 px de folga.
const GRID_KEY =
  'flex min-h-[50px] min-w-ps-touch flex-col items-center justify-center gap-1 rounded-ps-md px-1.5 transition-[box-shadow,transform] duration-150 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'
const GRID_IDLE = 'bg-ps-s2 text-ps-bone inset-ring inset-ring-ps-line hover:inset-ring-ps-line-3'
const GRID_CURRENT = 'bg-ps-or text-ps-on-or'
// O que o palco antigo faz com o tom original, alvo de 44 px: "Definir o tom original" ao lado do 0 na
// grade de semitons (a grade não cresce), e embaixo da grade "Redefinir detecção de tom" ou "Voltar pros semitons".
const ORIGINAL_BTN =
  'flex min-h-ps-touch min-w-ps-touch items-center justify-center rounded-ps-md px-3 text-center text-ps-sm leading-tight font-bold text-ps-mut inset-ring inset-ring-ps-line transition-[box-shadow,color] duration-150 hover:text-ps-bone hover:inset-ring-ps-line-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'
const FOOT_BTN = cx(ORIGINAL_BTN, 'mt-2.5 w-full')

/** Botão da grade: o rótulo em cima e ORIGINAL embaixo (reservado em todos, visível no original); o atual em laranja. */
function GridButton({ aria, original, current, wide = false, onChoose, children }: { aria: string; original: boolean; current: boolean; wide?: boolean; onChoose(): void; children: ReactNode }) {
  return (
    <button
      type="button" aria-pressed={current} aria-label={aria} onClick={() => onChoose()}
      className={cx(GRID_KEY, wide && 'col-span-3', current ? GRID_CURRENT : GRID_IDLE)}
    >
      <span className="text-ps-md leading-none font-extrabold whitespace-nowrap">{children}</span>
      <span
        data-original-tag="" aria-hidden="true"
        className={cx('text-[8.5px] leading-none font-extrabold tracking-[0.04em] max-[389px]:text-[8px] max-[389px]:tracking-normal max-[349px]:text-[7px]', original ? 'visible' : 'invisible', current ? 'text-ps-on-or' : 'text-ps-mut')}
      >
        ORIGINAL
      </span>
    </button>
  )
}

/**
 * A grade do TOM, igual na mesa e no palco de bolso: os 12 tons (o original marcado, o atual em laranja), pelo
 * caminho mais curto. Sem tom original nada trava (Ruling T13-semitom): a escolha é em semitons, de −6 a +6, e
 * "Definir o tom original" troca a grade pelos 12 tons. Com ele, "Redefinir detecção de tom" apaga o original.
 * Vive enquanto está aberta: fechar volta pros semitons.
 */
export function KeyGrid({ originalKey, pitch, onChangePitch, onSetOriginalKey, onDone }: KeyGridProps) {
  // Sem tom original: escolhendo o original (os 12 tons) em vez dos semitons.
  const [defining, setDefining] = useState(false)
  const shift = sanitizeSemitones(Math.round(pitch))
  const originalIndex = keyIndex(originalKey)
  const currentIndex = keyIndex(transposeKeyName(originalKey, shift))
  const choosingOriginal = defining && originalIndex === null

  // Escolher manda os semitons e fecha. O tom atual (null) só fecha: com mais de 6 semitons
  // (alcançável pelo +1/−1) o caminho mais curto trocaria a VS de oitava ao vivo.
  const choose = (semitones: number | null) => {
    if (semitones !== null) onChangePitch(sanitizeSemitones(semitones))
    onDone()
  }
  const setOriginal = (key: string | null) => {
    onSetOriginalKey(key)
    onDone()
  }

  return (
    <>
      <div className="mb-2.5 flex items-center justify-between gap-4">
        <span className="ps-label leading-none">Tom da música</span>
        <span className="text-ps-sm text-ps-mut">{originalIndex !== null ? 'original marcado' : choosingOriginal ? DEFINE_NOTE : SEMITONE_NOTE}</span>
      </div>
      {originalIndex !== null ? (
        <div data-key-grid="" className="grid grid-cols-6 gap-1.5 max-[349px]:gap-1">
          {KEY_NAMES.map((name, i) => {
            const label = transposeKeyName(originalKey, i - originalIndex) ?? name
            return (
              <GridButton
                key={name} aria={i === originalIndex ? `${label}, original` : label} original={i === originalIndex} current={i === currentIndex}
                onChoose={() => choose(i === currentIndex ? null : semitonesBetweenKeys(originalKey, KEY_NAMES[i]))}
              >
                <KeyName name={label} />
              </GridButton>
            )
          })}
        </div>
      ) : choosingOriginal ? (
        <div data-key-grid="" className="grid grid-cols-6 gap-1.5 max-[349px]:gap-1">
          {KEY_NAMES.map((name) => (
            <GridButton key={name} aria={`${name}, definir como tom original`} original={false} current={false} onChoose={() => setOriginal(name)}>
              <KeyName name={name} />
            </GridButton>
          ))}
        </div>
      ) : (
        // −6 a −1 na primeira linha; no meio o 0 (original) e "Definir o tom original"; +1 a +6 embaixo.
        <div className="grid grid-cols-6 gap-1.5 max-[349px]:gap-1">
          {SEMITONE_STEPS.map((n) => (
            <Fragment key={n}>
              <GridButton
                aria={semitoneLabel(n)} original={n === 0} current={n === shift} wide={n === 0} onChoose={() => choose(n === shift ? null : n)}
              >
                <span className="ps-num">{n === 0 ? '0' : shiftText(n)}</span>
              </GridButton>
              {n === 0 && (
                <button type="button" data-define-original="" onClick={() => setDefining(true)} className={cx(ORIGINAL_BTN, 'col-span-3')}>
                  Definir o tom original
                </button>
              )}
            </Fragment>
          ))}
        </div>
      )}
      {originalIndex !== null && (
        <button type="button" title="Apaga o tom original desta música (volta pro tom original e pra escolha em semitons)" onClick={() => setOriginal(null)} className={FOOT_BTN}>
          Redefinir detecção de tom
        </button>
      )}
      {choosingOriginal && (
        <button type="button" onClick={() => setDefining(false)} className={FOOT_BTN}>
          Voltar pros semitons
        </button>
      )}
    </>
  )
}
