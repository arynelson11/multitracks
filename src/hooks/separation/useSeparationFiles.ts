// Os arquivos da separação aberta: baixar cada faixa (WAV ou MP3) e publicar na Biblioteca da nuvem.
// Quem decide se o plano deixa é a tela; aqui só se faz.
import { useCallback, useState } from 'react'
import { CLOUD_COPY, DOWNLOAD_ERROR } from '../../components/separation/toolsCopy'
import { CLOUD_STATUS, publishToCloud } from '../../lib/separation/cloudPublish'
import { downloadStem, readDownloadFormat, writeDownloadFormat, type DownloadFormat } from '../../lib/separation/stemFiles'
import { trackLabel } from '../../lib/separation/tracks'
import type { SessionStem } from './useSeparationTracks'
import type { Marker } from '../../types'

export interface CloudForm { cover: File | null; publishGlobal: boolean }
export interface SeparationFiles {
  format: DownloadFormat
  setFormat(f: DownloadFormat): void
  downloadingId: string | null
  downloadError: string | null
  download(stem: SessionStem): Promise<void>
  cloud: CloudForm & { saving: boolean; progress: number; status: string; message: string | null }
  setCloud(p: Partial<CloudForm>): void
  /** Publica e grava a separação; verdadeiro se deu certo. */
  publish(i: { songName: string; artist: string; songKey: string; bpm: string; stems: readonly SessionStem[]; voiceGuide: (() => Promise<Blob | null>) | null; markers?: readonly Marker[] }): Promise<boolean>
  /** Limpa o andamento e a frase (a janela fechou). */
  resetCloud(): void
}

const IDLE = { saving: false, progress: 0, status: '', message: null as string | null }

export function useSeparationFiles(i: { userId: string | null; isAdmin: boolean; songName: string }): SeparationFiles {
  const { userId, isAdmin, songName } = i
  const [format, setFormatState] = useState<DownloadFormat>(() => readDownloadFormat())
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)
  const [form, setForm] = useState<CloudForm>({ cover: null, publishGlobal: false })
  const [run, setRun] = useState(IDLE)

  const setFormat = useCallback((f: DownloadFormat) => { setFormatState(f); writeDownloadFormat(f) }, [])
  const download = useCallback(async (stem: SessionStem) => {
    setDownloadError(null)
    setDownloadingId(stem.id)
    try {
      await downloadStem({ url: stem.url, songName, stemName: trackLabel(stem), format })
    } catch (e) {
      console.error('[Separação] a faixa não baixou', e)
      setDownloadError(DOWNLOAD_ERROR)
    } finally {
      // Outra faixa pode ter começado a descer enquanto esta terminava.
      setDownloadingId((id) => (id === stem.id ? null : id))
    }
  }, [songName, format])

  const { cover, publishGlobal } = form
  const publish: SeparationFiles['publish'] = useCallback(async (p) => {
    if (!p.songName.trim()) { setRun({ ...IDLE, message: CLOUD_COPY.needName }); return false }
    setRun({ ...IDLE, saving: true, status: CLOUD_STATUS.start })
    try {
      await publishToCloud({
        songName: p.songName, artist: p.artist, songKey: p.songKey, bpm: Number(p.bpm), cover, isGlobal: isAdmin && publishGlobal, userId,
        stems: p.stems.map(({ id, name, url }) => ({ id, name, url })), voiceGuide: p.voiceGuide, markers: p.markers,
      }, ({ status, progress }) => setRun((r) => ({ ...r, status, progress })))
      setRun({ saving: true, progress: 100, status: CLOUD_COPY.published, message: null })
      return true
    } catch (e) {
      setRun({ ...IDLE, message: CLOUD_COPY.error(e instanceof Error ? e.message : String(e)) })
      return false
    }
  }, [cover, publishGlobal, isAdmin, userId])

  return {
    format, setFormat, downloadingId, downloadError, download, publish,
    cloud: { ...form, ...run },
    setCloud: useCallback((p) => setForm((f) => ({ ...f, ...p })), []),
    resetCloud: useCallback(() => setRun(IDLE), []),
  }
}
