import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { SeparationSession } from '../../../../hooks/useSeparationSession'
import { StageDialog } from '../../../stage/StageDialog'
import { CloudSaveForm, type CloudSaveFormValues } from '../../CloudSaveForm'
import { DOWNLOAD_COPY } from '../../toolsCopy'

export interface CloudDialogProps {
  open: boolean
  session: SeparationSession
  /** O BPM no formulário, nos planos com a detecção (como hoje). */
  showBpm: boolean
  isAdmin: boolean
  onClose(): void
}

/** Publicada, a janela diz "Pronto!" e sai sozinha. */
const DONE_MS = 2000

/**
 * Salvar a separação na Biblioteca: o formulário de hoje numa janela do palco. Publicando, nada fecha.
 * Vai direto no `body`, pra cobrir a tela inteira mesmo com o painel numa folha que se move.
 */
export function CloudDialog({ open, ...rest }: CloudDialogProps) {
  return open ? createPortal(<OpenCloudDialog {...rest} />, document.body) : null
}

function OpenCloudDialog({ session, showBpm, isAdmin, onClose }: Omit<CloudDialogProps, 'open'>) {
  const { files, click, meta, tracks } = session
  const { cloud } = files
  const published = cloud.saving && cloud.progress >= 100
  const sending = cloud.saving && !published

  const live = useRef({ session, onClose })
  useLayoutEffect(() => { live.current = { session, onClose } })
  const close = useCallback(() => {
    live.current.session.files.resetCloud()
    live.current.onClose()
  }, [])
  useEffect(() => {
    if (!published) return
    const t = window.setTimeout(close, DONE_MS)
    return () => window.clearTimeout(t)
  }, [published, close])

  // O BPM só vale inteiro (o "7" de "72" não é um BPM): ao sair do campo ou ao publicar.
  const [bpm, setBpm] = useState<string | null>(null)
  const commitBpm = () => {
    if (bpm !== null && bpm !== click.bpm) click.setBpm(bpm)
    setBpm(null)
  }
  // Publica no desenho seguinte, com o BPM que acabou de valer.
  const [asked, setAsked] = useState(0)
  useEffect(() => { if (asked > 0) void live.current.session.publish() }, [asked])

  const change = (p: Partial<CloudSaveFormValues>) => {
    if (p.name !== undefined) session.setMeta({ songName: p.name })
    if (p.artist !== undefined) session.setMeta({ artist: p.artist })
    if (p.songKey !== undefined) session.setMeta({ songKey: p.songKey })
    if (p.bpm !== undefined) setBpm(p.bpm)
    if (p.cover !== undefined) files.setCloud({ cover: p.cover })
    if (p.publishGlobal !== undefined) files.setCloud({ publishGlobal: p.publishGlobal })
  }

  return (
    <StageDialog open title={DOWNLOAD_COPY.cloudTitle} onClose={close} dismissible={!sending} closeDisabled={sending}>
      <div onBlur={commitBpm}>
        <CloudSaveForm
          channels={tracks.stems.length} name={meta.songName} artist={meta.artist} bpm={bpm ?? click.bpm} songKey={meta.songKey}
          cover={cloud.cover} publishGlobal={cloud.publishGlobal} showBpm={showBpm} isAdmin={isAdmin}
          saving={cloud.saving} progress={cloud.progress} status={cloud.status} message={cloud.message}
          onChange={change} onSubmit={() => { commitBpm(); setAsked((n) => n + 1) }}
        />
      </div>
    </StageDialog>
  )
}
