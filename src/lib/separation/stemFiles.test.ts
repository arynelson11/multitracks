// @vitest-environment jsdom
// O Blob do jsdom não tem arrayBuffer(); o do Node tem, como nos navegadores.
import { Blob } from 'node:buffer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mp3 = vi.hoisted(() => ({ audioBlobToMp3Blob: vi.fn(), audioBlobToWavBlob: vi.fn() }))
vi.mock('../audioExport', () => mp3)

import { DOWNLOAD_FORMAT_KEY, downloadStem, readDownloadFormat, stemDownloadName, stemFileType, writeDownloadFormat } from './stemFiles'

const WAV = 'RIFF\0\0\0\0WAVEfmt '
const MP3 = 'ID3\u0004\0\0\0\0\0\0'

let clicked: { href: string; download: string }[] = []
beforeEach(() => {
  clicked = []
  mp3.audioBlobToMp3Blob.mockReset()
  mp3.audioBlobToWavBlob.mockReset()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ href: this.href, download: this.download })
  })
  URL.createObjectURL = vi.fn(() => 'blob:saida')
  URL.revokeObjectURL = vi.fn()
  localStorage.clear()
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('stemFiles', () => {
  it('stemDownloadName segue a regra de hoje', () => {
    expect(stemDownloadName('Águas Puras', 'Vocais', 'mp3')).toBe('_guas_Puras_Vocais.mp3')
    expect(stemDownloadName('', 'Baixo', 'wav')).toBe('stem_Baixo.wav')
  })

  it('readDownloadFormat: mp3 guardado vale; sem nada, wav; armazenamento quebrado volta wav', () => {
    expect(readDownloadFormat()).toBe('wav')
    writeDownloadFormat('mp3')
    expect(localStorage.getItem(DOWNLOAD_FORMAT_KEY)).toBe('mp3')
    expect(readDownloadFormat()).toBe('mp3')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado') })
    expect(readDownloadFormat()).toBe('wav')
    expect(() => writeDownloadFormat('wav')).not.toThrow()
  })

  it('downloadStem em WAV: o que já é WAV baixa como veio, com o nome certo', async () => {
    const wav = new Blob([WAV], { type: 'audio/wav' })
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => wav })))
    await downloadStem({ url: 'https://r2/vocais.wav', songName: 'Ao Vivo', stemName: 'Vocais', format: 'wav' })
    expect(mp3.audioBlobToMp3Blob).not.toHaveBeenCalled()
    expect(mp3.audioBlobToWavBlob).not.toHaveBeenCalled()
    expect(clicked).toEqual([{ href: 'blob:saida', download: 'Ao_Vivo_Vocais.wav' }])
  })

  // O motor entrega MP3, e até a v1.4.33 ele era guardado com nome de .wav: baixar em WAV
  // entregava um MP3 disfarçado, que programa de gravação recusa.
  it('downloadStem em WAV: MP3 guardado com nome de .wav vira WAV de verdade', async () => {
    const fake = new Blob([MP3], { type: 'audio/wav' })
    const real = new Blob([WAV], { type: 'audio/wav' })
    mp3.audioBlobToWavBlob.mockResolvedValue(real)
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => fake })))
    await downloadStem({ url: 'https://r2/vocais.wav', songName: 'Ao Vivo', stemName: 'Vocais', format: 'wav' })
    expect(mp3.audioBlobToWavBlob).toHaveBeenCalledWith(fake)
    expect(URL.createObjectURL).toHaveBeenCalledWith(real)
    expect(clicked[0].download).toBe('Ao_Vivo_Vocais.wav')
  })

  it('downloadStem em MP3: o que já é MP3 não é comprimido de novo', async () => {
    const same = new Blob([MP3], { type: 'audio/mpeg' })
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => same })))
    await downloadStem({ url: 'https://r2/vocais.mp3', songName: 'Ao Vivo', stemName: 'Vocais', format: 'mp3' })
    expect(mp3.audioBlobToMp3Blob).not.toHaveBeenCalled()
    expect(URL.createObjectURL).toHaveBeenCalledWith(same)
  })

  it('stemFileType: a faixa é guardada com a extensão e o tipo do arquivo que chegou', () => {
    expect(stemFileType('https://de2.mvsep.com/storage/processed/ab/x_vocals.mp3')).toEqual({ ext: 'mp3', contentType: 'audio/mpeg' })
    expect(stemFileType('https://replicate.delivery/pbxt/a/vocals.MP3?x=1')).toEqual({ ext: 'mp3', contentType: 'audio/mpeg' })
    for (const url of ['https://r2/vocals.wav', 'https://r2/sem-extensao', 'blob:http://x/1'])
      expect(stemFileType(url)).toEqual({ ext: 'wav', contentType: 'audio/wav' })
  })

  it('downloadStem em MP3 converte a 320 kbps e baixa com o nome certo', async () => {
    const wav = new Blob([WAV], { type: 'audio/wav' })
    mp3.audioBlobToMp3Blob.mockResolvedValue(new Blob(['y'], { type: 'audio/mpeg' }))
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => wav })))
    await downloadStem({ url: 'https://r2/vocais.wav', songName: 'Ao Vivo', stemName: 'Vocais', format: 'mp3' })
    expect(mp3.audioBlobToMp3Blob).toHaveBeenCalledWith(wav, 320)
    expect(clicked[0].download).toBe('Ao_Vivo_Vocais.mp3')
  })

  it('downloadStem lança quando o arquivo não chega', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('sem internet') }))
    await expect(downloadStem({ url: 'https://r2/a.wav', songName: 'A', stemName: 'B', format: 'wav' })).rejects.toThrow()
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, blob: async () => new Blob([]) })))
    await expect(downloadStem({ url: 'https://r2/a.wav', songName: 'A', stemName: 'B', format: 'wav' })).rejects.toThrow()
    expect(clicked).toEqual([])
  })
})
