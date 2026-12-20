// @vitest-environment jsdom
// Baixar as faixas e publicar na nuvem pela separação aberta (plano de 2026-12-20): o formato lembrado, o
// WAV de verdade mesmo quando o arquivo guardado é um MP3, o erro virando frase, e publicar.
// O Blob do jsdom não tem arrayBuffer(); o do Node tem, como nos navegadores.
import { Blob as NodeBlob } from 'node:buffer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { CLOUD_COPY, DOWNLOAD_ERROR } from '../../components/separation/toolsCopy'
import { CLOUD_STATUS, type CloudPublishInput } from '../../lib/separation/cloudPublish'
import { FakeAudioBuffer, FakeAudioContext } from '../../test/fakeAudio'
import { separation } from './separationTestKit'
import { useSeparationFiles } from './useSeparationFiles'
import type { SessionStem } from './useSeparationTracks'

const mp3 = vi.hoisted(() => ({ audioBlobToMp3Blob: vi.fn() }))
const nuvem = vi.hoisted(() => ({ publishToCloud: vi.fn() }))
vi.mock('../../lib/audioExport', async (orig) => ({ ...(await orig<typeof import('../../lib/audioExport')>()), ...mp3 }))
vi.mock('../../lib/separation/cloudPublish', async (orig) => ({ ...(await orig<typeof import('../../lib/separation/cloudPublish')>()), ...nuvem }))

const MP3_FILE = 'ID3\u0004\0\0\0\0\0\0'
const STEMS: SessionStem[] = separation(['vocals', 'drums']).stems.map((s) => ({ ...s, key: s.url }))
/** O que saiu pra pasta de downloads. */
let files: { name: string; file: NodeBlob }[]
let served: () => Promise<unknown>

beforeEach(() => {
  files = []
  served = async () => ({ ok: true, blob: async () => new NodeBlob([MP3_FILE], { type: 'audio/wav' }) })
  const made: NodeBlob[] = []
  vi.stubGlobal('Blob', NodeBlob)
  vi.stubGlobal('fetch', vi.fn(() => served()))
  vi.stubGlobal('OfflineAudioContext', function () { return new FakeAudioContext({ sampleRate: 44100, decode: () => new FakeAudioBuffer(2, 441, 44100) }) })
  URL.createObjectURL = (b) => `blob:local/${made.push(b as unknown as NodeBlob) - 1}`
  URL.revokeObjectURL = () => {}
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, file: made[Number(this.href.split('/').pop())] })
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mp3.audioBlobToMp3Blob.mockReset()
  nuvem.publishToCloud.mockReset()
  nuvem.publishToCloud.mockResolvedValue(undefined)
  localStorage.clear()
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const open = (over: Partial<Parameters<typeof useSeparationFiles>[0]> = {}) =>
  renderHook(() => useSeparationFiles({ userId: 'u1', isAdmin: false, songName: 'Canção de Teste', ...over })).result
const contentOf = async (b: NodeBlob) => new TextDecoder('latin1').decode(await b.arrayBuffer())

describe('baixar', () => {
  it('começa em WAV e lembra o formato escolhido pra próxima separação', () => {
    const first = open()
    expect(first.current.format).toBe('wav')
    act(() => first.current.setFormat('mp3'))
    expect(first.current.format).toBe('mp3')
    expect(open().current.format).toBe('mp3')
  })

  it('em WAV sai um WAV de verdade, mesmo com um MP3 guardado com nome de .wav, com o nome da tela', async () => {
    const f = open()
    await act(() => f.current.download(STEMS[0]))
    expect(files.map((x) => x.name)).toEqual(['Can__o_de_Teste_Voz.wav'])
    const text = await contentOf(files[0].file)
    expect([text.slice(0, 4), text.slice(8, 12)]).toEqual(['RIFF', 'WAVE'])
    // 441 amostras de 16 bits nos dois lados, depois do cabeçalho.
    expect(files[0].file.size).toBe(44 + 441 * 4)
    expect(f.current).toMatchObject({ downloadingId: null, downloadError: null })
  })

  it('em MP3 sai convertido, com a extensão certa', async () => {
    served = async () => ({ ok: true, blob: async () => new NodeBlob(['RIFF\0\0\0\0WAVEfmt ']) })
    const converted = new NodeBlob([MP3_FILE])
    mp3.audioBlobToMp3Blob.mockResolvedValue(converted)
    const f = open()
    act(() => f.current.setFormat('mp3'))
    await act(() => f.current.download(STEMS[1]))
    expect(files).toEqual([{ name: 'Can__o_de_Teste_Bateria.mp3', file: converted }])
  })

  it('mostra qual faixa está descendo; o erro vira a frase na tela (sem alerta do navegador), e baixar de novo limpa ela', async () => {
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const good = served
    let fail!: () => void
    served = () => new Promise((_, no) => { fail = () => no(new TypeError('Failed to fetch')) })
    const f = open()
    act(() => { void f.current.download(STEMS[1]) })
    expect(f.current.downloadingId).toBe('drums')
    await act(async () => fail())
    expect(f.current).toMatchObject({ downloadingId: null, downloadError: DOWNLOAD_ERROR })
    expect(files).toEqual([])
    expect(alerta).not.toHaveBeenCalled()
    served = good
    await act(() => f.current.download(STEMS[1]))
    expect(f.current.downloadError).toBeNull()
    expect(files).toHaveLength(1)
  })

  it('duas seguidas: quando a primeira termina, o aviso continua na que ainda desce', async () => {
    const ends: (() => void)[] = []
    const good = served
    served = () => new Promise((ok) => { ends.push(() => ok(good())) })
    const f = open()
    let first!: Promise<void>
    act(() => { first = f.current.download(STEMS[0]) })
    act(() => { void f.current.download(STEMS[1]) })
    await act(async () => { ends[0](); await first })
    expect(files).toHaveLength(1)
    expect(f.current.downloadingId).toBe('drums')
  })
})

describe('publicar', () => {
  const song = { songName: 'Canção de Teste', artist: 'Banda de Teste', songKey: 'G', bpm: '98.4', stems: STEMS, voiceGuide: null }
  const sent = () => nuvem.publishToCloud.mock.calls[0][0] as CloudPublishInput

  it('sem o nome da música, pede o nome e não manda nada', async () => {
    const f = open()
    let ok: boolean | undefined
    await act(async () => { ok = await f.current.publish({ ...song, songName: '   ' }) })
    expect(ok).toBe(false)
    expect(f.current.cloud).toMatchObject({ saving: false, message: CLOUD_COPY.needName })
    expect(nuvem.publishToCloud).not.toHaveBeenCalled()
  })

  it('manda a música, a capa, as faixas e a voz guia; mostra o andamento e termina em 100%', async () => {
    const cover = new File(['x'], 'capa.png')
    const guide = async () => null
    let end!: () => void
    nuvem.publishToCloud.mockImplementation(() => new Promise<void>((r) => { end = r }))
    const f = open()
    act(() => f.current.setCloud({ cover }))
    let ok: boolean | undefined
    act(() => { void f.current.publish({ ...song, voiceGuide: guide }).then((r) => { ok = r }) })
    expect(f.current.cloud).toMatchObject({ saving: true, progress: 0, status: CLOUD_STATUS.start, message: null })
    expect(sent()).toEqual({
      songName: 'Canção de Teste', artist: 'Banda de Teste', songKey: 'G', bpm: 98.4, cover, isGlobal: false, userId: 'u1', voiceGuide: guide,
      stems: STEMS.map(({ id, name, url }) => ({ id, name, url })),
    })
    act(() => nuvem.publishToCloud.mock.calls[0][1]({ status: 'Enviando Voz pra nuvem (1 de 2)...', progress: 50 }))
    expect(f.current.cloud).toMatchObject({ status: 'Enviando Voz pra nuvem (1 de 2)...', progress: 50 })
    await act(async () => end())
    expect(ok).toBe(true)
    expect(f.current.cloud).toMatchObject({ progress: 100, status: CLOUD_COPY.published, message: null })
    act(() => f.current.resetCloud())
    expect(f.current.cloud).toEqual({ cover, publishGlobal: false, saving: false, progress: 0, status: '', message: null })
  })

  it.each([[true, true, true], [true, false, false], [false, true, false]])('admin %s e "pra todos" marcado %s: vai pra todos %s', async (isAdmin, marked, isGlobal) => {
    const f = open({ isAdmin })
    act(() => f.current.setCloud({ publishGlobal: marked }))
    await act(() => f.current.publish(song))
    expect(sent().isGlobal).toBe(isGlobal)
  })

  it('não publicou: a frase aparece e dá pra tentar de novo', async () => {
    nuvem.publishToCloud.mockRejectedValueOnce(new Error('HTTP 500'))
    const f = open()
    let ok: boolean | undefined
    await act(async () => { ok = await f.current.publish(song) })
    expect(ok).toBe(false)
    expect(f.current.cloud).toMatchObject({ saving: false, progress: 0, message: CLOUD_COPY.error('HTTP 500') })
    await act(async () => { ok = await f.current.publish(song) })
    expect(ok).toBe(true)
    expect(f.current.cloud.message).toBeNull()
  })
})
