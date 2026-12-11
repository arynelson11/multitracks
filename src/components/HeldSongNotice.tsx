import { RETRY_HELD_LABEL } from '../lib/familyCopy'
import { Button, Notice, cx } from './ui'

export interface HeldSongNoticeProps {
  /** A frase (heldNote em familyCopy.ts). */
  text: string
  /** "Tentar abrir": só na música que derrubou a página da última vez. */
  onRetry?: () => void
  className?: string
}

/**
 * A música do repertório guardada sem abrir no aparelho com pouca memória (T5 de 2026-11-29), no
 * lugar dos canais do mixer nos dois palcos: o aviso em âmbar e, na que derrubou a página da última
 * vez, o "Tentar abrir".
 */
export function HeldSongNotice({ text, onRetry, className }: HeldSongNoticeProps) {
  return (
    <div data-held-song="" className={cx('m-auto flex max-w-md flex-col items-center gap-3 px-4 py-3 text-center font-ps-sans', className)}>
      <Notice tone="alert" role="status" className="w-full">{text}</Notice>
      {onRetry && <Button tone="primary" onClick={onRetry}>{RETRY_HELD_LABEL}</Button>}
    </div>
  )
}
