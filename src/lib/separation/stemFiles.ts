// Baixar uma faixa da separação, fora da tela (Parte 3): o formato escolhido (WAV ou MP3, guardado
// no aparelho), o nome do arquivo e o download. Usado pelo Separador de reserva e pelo painel
// SEPARAÇÃO do palco. Erro lança; quem chama mostra a frase na tela.
import { audioBlobToMp3Blob, audioBlobToWavBlob } from '../audioExport'

export type DownloadFormat = 'wav' | 'mp3'
export const DOWNLOAD_FORMAT_KEY = 'playback-studio:download-format'

export function readDownloadFormat(): DownloadFormat {
  try {
    return window.localStorage.getItem(DOWNLOAD_FORMAT_KEY) === 'mp3' ? 'mp3' : 'wav'
  } catch {
    return 'wav'
  }
}

export function writeDownloadFormat(f: DownloadFormat): void {
  try {
    window.localStorage.setItem(DOWNLOAD_FORMAT_KEY, f)
  } catch {
    // Armazenamento bloqueado: o formato vale só nesta sessão.
  }
}

/** A regra de hoje: tudo que não é letra sem acento ou número vira _, sem nome vira 'stem'. */
export function stemDownloadName(songName: string, stemName: string, ext: DownloadFormat): string {
  return `${(songName || 'stem').replace(/[^a-zA-Z0-9]/g, '_')}_${stemName}.${ext}`
}

/** Extensão e tipo com que a faixa é guardada: MP3 quando o motor entregou MP3, senão WAV. */
export function stemFileType(url: string): { ext: DownloadFormat; contentType: string } {
  return /\.mp3(?:[?#]|$)/i.test(url) ? { ext: 'mp3', contentType: 'audio/mpeg' } : { ext: 'wav', contentType: 'audio/wav' }
}

// Pelo conteúdo, não pelo nome: até a v1.4.33 o MP3 do motor era guardado com nome de .wav.
async function contentFormat(blob: Blob): Promise<DownloadFormat | null> {
  const b = new Uint8Array(await blob.slice(0, 12).arrayBuffer())
  const text = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to))
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return 'wav'
  if (text(0, 3) === 'ID3' || (b.length > 1 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'mp3'
  return null
}

/**
 * Baixa a faixa no formato escolhido (MP3 a 320 kbps). O que já está nele sai como veio;
 * o resto é convertido. Lança se o arquivo não chega ou não dá pra ler.
 */
export async function downloadStem(i: { url: string; songName: string; stemName: string; format: DownloadFormat }): Promise<void> {
  const res = await fetch(i.url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  const useMp3 = i.format === 'mp3'
  const ready = (await contentFormat(blob)) === i.format
  const outBlob = ready ? blob : useMp3 ? await audioBlobToMp3Blob(blob, 320) : await audioBlobToWavBlob(blob)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(outBlob)
  a.download = stemDownloadName(i.songName, i.stemName, useMp3 ? 'mp3' : 'wav')
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  const href = a.href
  setTimeout(() => URL.revokeObjectURL(href), 10000)
}
