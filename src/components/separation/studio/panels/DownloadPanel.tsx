import { useState } from 'react'
import { CloudUpload, Lock } from 'lucide-react'
import { trackColor, trackKind, trackLabel } from '../../../../lib/separation/tracks'
import { Button, Notice, Segmented } from '../../../ui'
import { DOWNLOAD_COPY } from '../../toolsCopy'
import type { ToolPanelProps } from '../contracts'
import { CloudDialog } from './CloudDialog'
import { PanelFrame } from './PanelFrame'
import { Note, Row, WideButton } from './parts'
import { TrackIcon } from '../studioIcons'

// Na tela baixa a frase da nuvem desce pro corpo: no pé ela tirava o lugar da lista.
const LOW_HIDDEN = '[@media(max-height:600px)]:hidden'
const LOW_ONLY = 'hidden [@media(max-height:600px)]:block'

/** BAIXAR: cada faixa em WAV ou MP3 e, no pé, a música inteira na Biblioteca. */
export function DownloadPanel({ tool, session, plan, isAdmin, onBlocked, onClose }: ToolPanelProps) {
  const { files, tracks } = session
  const [cloudOpen, setCloudOpen] = useState(false)
  return (
    <PanelFrame
      tool={tool} title={DOWNLOAD_COPY.title} onClose={onClose}
      foot={<>
        <Note className={LOW_HIDDEN}>{DOWNLOAD_COPY.cloudNote}</Note>
        <WideButton
          icon={<CloudUpload className="size-[17px]" />} locked={plan.cloud ? null : DOWNLOAD_COPY.cloudLocked}
          onClick={() => (plan.cloud ? setCloudOpen(true) : onBlocked('cloud'))}
        >
          {DOWNLOAD_COPY.cloud}
        </WideButton>
      </>}
    >
      {files.downloadError && <Notice tone="alert" role="alert">{files.downloadError}</Notice>}
      <Row>
        <span className="ps-label">{DOWNLOAD_COPY.format}</span>
        <Segmented
          aria-label={DOWNLOAD_COPY.format} className="w-[150px] [&>button]:grow"
          options={[{ value: 'wav', label: 'WAV' }, { value: 'mp3', label: 'MP3' }]}
          value={files.format} onChange={(f) => { if (f !== files.format) files.setFormat(f) }}
        />
      </Row>
      <ul className="flex flex-col gap-1.5">
        {tracks.stems.map((stem) => {
          const name = trackLabel(stem)
          const busy = files.downloadingId === stem.id
          return (
            <li key={stem.id} data-download-row={stem.id} className="flex min-h-[50px] items-center gap-2.5 rounded-ps-lg bg-ps-s1 py-[3px] pr-1 pl-3 inset-ring inset-ring-ps-line">
              <span aria-hidden="true" className="flex shrink-0" style={{ color: trackColor(stem) }}><TrackIcon kind={trackKind(stem)} className="size-5" /></span>
              <span className="min-w-0 flex-1 text-[13.5px] leading-snug font-bold break-words">{name}</span>
              <Button
                disabled={busy} aria-label={busy ? DOWNLOAD_COPY.downloadingLabel(name) : DOWNLOAD_COPY.downloadLabel(name, files.format)}
                title={plan.download ? undefined : DOWNLOAD_COPY.locked} icon={plan.download ? undefined : <Lock className="size-3.5" />}
                onClick={() => { if (plan.download) void files.download(stem); else onBlocked('download') }}
              >
                {busy ? DOWNLOAD_COPY.downloading : DOWNLOAD_COPY.download}
              </Button>
            </li>
          )
        })}
      </ul>
      <Note>{DOWNLOAD_COPY.note}</Note>
      <Note className={LOW_ONLY}>{DOWNLOAD_COPY.cloudNote}</Note>
      <CloudDialog open={cloudOpen} session={session} showBpm={plan.bpmDetection} isAdmin={isAdmin} onClose={() => setCloudOpen(false)} />
    </PanelFrame>
  )
}
