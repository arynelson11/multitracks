import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { SessionStem } from '../../../hooks/separation/useSeparationTracks'
import { isSectionCue } from '../../../lib/separation/timeline'
import { isGenerated, trackColor } from '../../../lib/separation/tracks'
import { StageDialog } from '../../stage/StageDialog'
import { dialogOf } from '../../stage/useBusyFocus'
import { Button, Notice, cx } from '../../ui'
import { GUIDE_COPY, SEND_COPY, goingText } from '../toolsCopy'
import type { SendDialogProps } from './contracts'
import { useSendToStage, type SendPhase } from './useSendToStage'

/** Levar a separação pro Multitracks, atualizar o click, a voz guia e as seções que estão lá, ou abrir. */
export function SendDialog({ open, ...rest }: SendDialogProps) {
  return open ? <OpenSendDialog {...rest} /> : null
}

const RUNNING: readonly SendPhase[] = ['guardando', 'levando', 'abrindo', 'atualizando']

function OpenSendDialog({ session, stage, onClose }: Omit<SendDialogProps, 'open'>) {
  const s = useSendToStage(session, stage, onClose)
  const { guide, click, tracks } = session
  const { songName } = session.meta
  const { phase } = s
  const contentRef = useRef<HTMLDivElement>(null)
  useMainFocus(contentRef, phase)

  const { stems } = tracks
  const songs = stems.filter((t) => !isGenerated(t)).length
  const stale = guide.hasGuide && guide.pending
  const wait = click.busy === 'click' ? SEND_COPY.waitClick : guide.busy === 'render' && !stale ? SEND_COPY.waitGuide : null
  const busy = click.busy === 'click' || guide.busy === 'render'
  const running = RUNNING.includes(phase)
  const hasChanges = s.changed.click || s.changed.guide || s.changed.sections

  // A frase do erro é a da tentativa feita aqui, não a de uma detecção que falhou antes no painel.
  const [tried, setTried] = useState(false)
  const pendingGuide = stale && (
    <Notice className="flex flex-col items-start gap-2.5">
      <span>{SEND_COPY.pendingGuide}</span>
      {tried && guide.message && <span role="alert" className="font-semibold text-ps-alert">{guide.message}</span>}
      <Button disabled={guide.busy !== null} onClick={() => { setTried(true); void guide.commit() }}>{guide.busy === 'render' ? GUIDE_COPY.updating : GUIDE_COPY.update}</Button>
    </Notice>
  )

  const view: { title: string; body: ReactNode; footer?: ReactNode } = (() => {
    switch (phase) {
      case 'perguntar':
        return {
          title: SEND_COPY.ask(songName),
          body: <>
            {pendingGuide}
            <TrackBars stems={stems} />
            <p>{goingText(songs, { click: click.hasClick, guide: guide.hasGuide, sections: guide.cues.filter(isSectionCue).length })}</p>
            <p>{SEND_COPY.stays}</p>
            {wait && <p role="status">{wait}</p>}
          </>,
          footer: <>
            <Button tone="ghost" onClick={onClose}>{SEND_COPY.no}</Button>
            <Button tone="primary" data-main="" disabled={busy} onClick={() => void s.send()}>{SEND_COPY.yes}</Button>
          </>,
        }
      case 'guardando':
      case 'levando':
      case 'abrindo':
        return {
          title: SEND_COPY.ask(songName),
          body: <>
            <TrackBars stems={stems} progress={{ done: s.done, total: s.total || stems.length }} />
            <p role="status">{phase === 'guardando' ? SEND_COPY.saving : phase === 'levando' ? SEND_COPY.taking(s.done, s.total) : SEND_COPY.opening}</p>
          </>,
          footer: <Button data-main="" disabled={s.cancelling} onClick={s.cancel}>{s.cancelling ? SEND_COPY.cancelling : SEND_COPY.cancel}</Button>,
        }
      case 'pronto':
        return { title: SEND_COPY.done, body: <p>{SEND_COPY.doneText(songName)}</p>, footer: <StayOrOpen onStay={onClose} onOpen={s.open} /> }
      case 'erro':
      case 'erro-atualizar':
        return {
          title: phase === 'erro' ? SEND_COPY.failedTitle : SEND_COPY.updateFailedTitle,
          body: <Notice tone="alert" role="alert">{s.error}</Notice>,
          footer: <>
            <Button tone="ghost" onClick={onClose}>{SEND_COPY.close}</Button>
            <Button tone="primary" data-main="" onClick={() => void (phase === 'erro' ? s.send() : s.update())}>{SEND_COPY.retry}</Button>
          </>,
        }
      case 'no-repertorio':
        return {
          title: SEND_COPY.already,
          body: <>
            {pendingGuide}
            <p>{hasChanges ? SEND_COPY.changed(s.changed) : SEND_COPY.alreadyText(songName)}</p>
            {wait && <p role="status">{wait}</p>}
          </>,
          footer: hasChanges ? <>
            <Button onClick={s.open}>{SEND_COPY.open}</Button>
            <Button tone="primary" data-main="" disabled={busy} onClick={() => void s.update()}>{SEND_COPY.update}</Button>
          </> : <StayOrOpen onStay={onClose} onOpen={s.open} />,
        }
      case 'atualizando':
        return { title: SEND_COPY.already, body: <p role="status">{SEND_COPY.updating}</p> }
      case 'atualizado':
        return { title: SEND_COPY.updated, body: s.updated && <p>{SEND_COPY.updatedText(s.updated)}</p>, footer: <StayOrOpen onStay={onClose} onOpen={s.open} /> }
    }
  })()

  return (
    <StageDialog open title={view.title} onClose={onClose} closeDisabled={running} footer={view.footer}>
      <div ref={contentRef} data-send-dialog={phase} className="flex flex-col gap-4 text-[14px] leading-[1.45] text-pretty text-ps-bone/80">{view.body}</div>
    </StageDialog>
  )
}

function StayOrOpen({ onStay, onOpen }: { onStay(): void; onOpen(): void }) {
  return (
    <>
      <Button onClick={onStay}>{SEND_COPY.stay}</Button>
      <Button tone="primary" data-main="" onClick={onOpen}>{SEND_COPY.open}</Button>
    </>
  )
}

/** Uma tira por faixa, na cor dela (mais finas no celular deitado). Levando, cada uma acende quando a faixa chega no aparelho. */
function TrackBars({ stems, progress }: { stems: readonly SessionStem[]; progress?: { done: number; total: number } }) {
  const lit = progress ? Math.round((progress.done / Math.max(1, progress.total)) * stems.length) : 0
  const meaning = progress
    ? { role: 'progressbar', 'aria-label': SEND_COPY.takingLabel, 'aria-valuemin': 0, 'aria-valuemax': progress.total, 'aria-valuenow': progress.done }
    : { 'aria-hidden': true }
  return (
    <div {...meaning} className="grid gap-[3px] rounded-ps-lg bg-ps-ink-0 p-2.5 inset-ring inset-ring-ps-line">
      {stems.map((t, i) => (
        <span
          key={t.id} data-send-track={t.id} data-lit={i < lit ? '' : undefined}
          className={cx('block h-[9px] rounded-[3px] [@media(max-height:430px)]:h-[5px] transition-opacity duration-200 motion-reduce:transition-none', i < lit ? 'opacity-100' : 'opacity-35')}
          style={{ backgroundColor: trackColor(t) }}
        />
      ))}
    </div>
  )
}

/**
 * O foco da janela: a cada estado, no botão principal dele (`data-main`). Se o botão em foco some ou
 * desliga no meio do caminho, o foco não fica perdido na tela de trás.
 */
function useMainFocus(contentRef: RefObject<HTMLElement | null>, phase: SendPhase): void {
  useLayoutEffect(() => { focusMain(contentRef.current) }, [contentRef, phase])
  useEffect(() => {
    const now = document.activeElement
    if (!now || now === document.body || (now instanceof HTMLButtonElement && now.disabled)) focusMain(contentRef.current)
  })
}

function focusMain(content: HTMLElement | null): void {
  const dialog = dialogOf(content)
  const main = dialog?.querySelector<HTMLElement>('[data-main]:not(:disabled)')
  ;(main ?? dialog)?.focus({ preventScroll: true })
}
