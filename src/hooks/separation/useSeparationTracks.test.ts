// @vitest-environment jsdom
// As faixas da separação aberta (plano de 2026-12-20): o motor e as ondas de verdade sobre um aparelho de
// mentira. O click e a voz guia gerados tocam na hora, sobem por trás e trocam de endereço sem carregar
// de novo; a miniatura é feita uma vez; sair solta o áudio e os endereços locais.
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { CLICK_ID, GUIDE_ID } from '../../lib/separation/tracks'
import { thumbOf, thumbValues } from '../../lib/separation/waveform'
import { asFake, valueAt } from '../../test/fakeAudio'
import { audioFile, FakeCloud, FakeDevice, gate, separation, stemUrl } from './separationTestKit'
import { useSeparationTracks, type SeparationSource } from './useSeparationTracks'

const r2 = vi.hoisted(() => ({ uploadToR2: vi.fn() }))
vi.mock('../../lib/r2', () => r2)

let device: FakeDevice
let cloud: FakeCloud
beforeEach(() => {
  vi.useFakeTimers()
  device = new FakeDevice()
  cloud = new FakeCloud()
  r2.uploadToR2.mockImplementation(cloud.upload)
  vi.stubGlobal('AudioContext', device.Context)
  vi.stubGlobal('fetch', device.fetch)
  URL.createObjectURL = device.createObjectURL
  URL.revokeObjectURL = device.revokeObjectURL
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(async () => { cleanup(); cloud.close(); await vi.advanceTimersByTimeAsync(0); vi.useRealTimers(); vi.unstubAllGlobals() })

const settle = (ms = 50) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
function open(source: SeparationSource = separation(), o: { strict?: boolean } = {}) {
  const late = vi.fn()
  const hook = renderHook(() => useSeparationTracks(source, { userId: 'u1', onLateUpload: late }), o.strict ? { wrapper: StrictMode } : {})
  const now = () => hook.result.current
  return {
    late, now, close: () => hook.unmount(),
    stem: (id: string) => now().stems.find((s) => s.id === id),
    play: () => act(async () => { await now().engine.play() }),
    make: (id: typeof CLICK_ID | typeof GUIDE_ID, name: string, file = audioFile()) => act(async () => { now().putGenerated(id, file, name) }),
  }
}
async function loaded(source?: SeparationSource, o?: { strict?: boolean }) {
  const s = open(source, o)
  await settle()
  return s
}
const clock = (t: number) => { device.openContexts()[0].currentTime = t }
/** O volume que sai de uma faixa, depois que a mudança se acomodou. */
const heard = (s: ReturnType<typeof open>, id: string) => valueAt(asFake(s.now().engine.nodesFor(id)!.gain).gain, device.openContexts()[0].currentTime + 1)
/** Todas tocando o mesmo ponto da música no mesmo instante. */
function expectInSync(count: number) {
  const live = device.sounding()
  expect(live).toHaveLength(count)
  expect(new Set(live.map(({ starts: [s] }) => Math.round((s.offset! - s.when) * 1e6))).size).toBe(1)
}

describe('abrir', () => {
  it('mostra Click, Voz guia e a ordem do palco; baixa uma por vez, a bateria primeiro e os gerados no fim', async () => {
    const s = await loaded(separation(['vocals', 'voiceguide', 'bass', 'metronome', 'drums']))
    expect(s.now().stems.map((x) => x.id)).toEqual(['metronome', 'voiceguide', 'drums', 'bass', 'vocals'])
    expect(device.fetched).toEqual(['drums', 'bass', 'vocals', 'metronome', 'voiceguide'].map(stemUrl))
    expect(Object.values(s.now().audio.status)).toEqual(Array(5).fill('pronta'))
  })

  it('o mixer guardado volta; a faixa antiga sem ele abre em 0 dB no centro', async () => {
    const src = separation(['vocals', 'drums'])
    src.stems[0].state = { volume: 0.3, pan: -0.5, muted: true, soloed: false }
    delete src.stems[1].state
    const s = await loaded(src)
    expect(s.now().mix).toEqual({ vocals: { volume: 0.3, pan: -0.5, muted: true, soloed: false }, drums: { volume: 1, pan: 0, muted: false, soloed: false } })
  })

  it('mexer no mixer tocando não para nem recomeça a música; tirar todos os mudos e todos os solos', async () => {
    const s = await loaded()
    await s.play()
    const before = device.sounding()
    expectInSync(3)
    act(() => {
      s.now().setMix('vocals', { volume: 0.4 })
      s.now().setMix('vocals', { muted: true })
      s.now().setMix('drums', { soloed: true, pan: 0.5 })
      s.now().setMaster(0.5)
    })
    expect(s.now().mix.vocals).toEqual({ volume: 0.4, pan: 0, muted: true, soloed: false })
    expect(s.now().master).toBe(0.5)
    expect(['vocals', 'drums', 'bass'].map((id) => heard(s, id))).toEqual([expect.closeTo(0, 5), expect.closeTo(1, 5), expect.closeTo(0, 5)])
    act(() => s.now().clearMix('muted'))
    expect([s.now().mix.vocals.muted, s.now().mix.drums.soloed]).toEqual([false, true])
    act(() => s.now().clearMix('soloed'))
    expect(s.now().mix.drums).toEqual({ volume: 1, pan: 0.5, muted: false, soloed: false })
    expect(heard(s, 'vocals')).toBeCloseTo(0.4, 5)
    expect(device.sounding()).toEqual(before)
  })
})

describe('o click e a voz guia gerados', () => {
  it('entra tocando junto com a música, na hora, pelo endereço local', async () => {
    const s = await loaded()
    await s.play()
    clock(5)
    await s.make(CLICK_ID, 'click_1.wav')
    await settle()
    expect(s.stem(CLICK_ID)).toMatchObject({ name: 'Metrônomo', url: 'blob:local/1', key: 'click_1.wav' })
    expect(s.now().audio.status[CLICK_ID]).toBe('pronta')
    expectInSync(4)
    expect(cloud.uploads).toHaveLength(1)
    // O click e a voz guia novos entram um pouco abaixo, como hoje.
    expect(s.now().mix[CLICK_ID]).toEqual({ volume: 0.8, pan: 0, muted: false, soloed: false })
    await s.make(GUIDE_ID, 'voz_guia_1.wav')
    expect(s.now().mix[GUIDE_ID]).toEqual({ volume: 0.9, pan: 0, muted: false, soloed: false })
    expect(s.stem(GUIDE_ID)!.name).toBe('Voz Guia')
  })

  it('sobe pra pasta da separação e troca de endereço sem carregar de novo nem parar', async () => {
    const s = await loaded()
    await s.play()
    await s.make(CLICK_ID, 'click_1.wav')
    await settle()
    const playing = device.sounding()
    const downloads = device.fetched.length
    const [up] = cloud.uploads
    expect(up.path).toBe('stems/u1/sep_1/click_1.wav')
    expect(up.file).toMatchObject({ name: 'click_1.wav', type: 'audio/wav' })
    up.done()
    await settle()
    expect(s.stem(CLICK_ID)!.url).toBe(up.url)
    expect(s.late).not.toHaveBeenCalled()
    // O endereço local é solto depois de um tempo, e nada é baixado outra vez.
    await settle(60_000)
    expect(device.local.size).toBe(0)
    expect(device.fetched).toHaveLength(downloads)
    expect(device.sounding()).toEqual(playing)
  })

  it('é o mesmo áudio antes de subir, depois e ao reabrir; outro click é outro áudio', async () => {
    const s = await loaded()
    await s.make(CLICK_ID, 'click_1766224800000.wav')
    await s.make(GUIDE_ID, 'voz_guia_1766224800001.wav')
    const keys = () => [CLICK_ID, GUIDE_ID].map((id) => s.stem(id)!.key)
    const before = keys()
    for (const up of cloud.uploads) up.done()
    await settle()
    expect(keys()).toEqual(before)
    const again = open(separation(undefined, { stems: s.now().stems.map(({ id, name, url, color }) => ({ id, name, url, color })) }))
    expect([CLICK_ID, GUIDE_ID].map((id) => again.stem(id)!.key)).toEqual(before)
    await s.make(CLICK_ID, 'click_1766224800009.wav')
    expect(s.stem(CLICK_ID)!.key).not.toBe(before[0])
  })

  it('envio que falha: o canal fica só nesta sessão, tocando pelo endereço local', async () => {
    const s = await loaded()
    await s.make(CLICK_ID, 'click_1.wav')
    cloud.uploads[0].fail()
    await settle(60_000)
    expect(s.stem(CLICK_ID)!.url).toBe('blob:local/1')
    expect(s.now().audio.status[CLICK_ID]).toBe('pronta')
    expect(s.late).not.toHaveBeenCalled()
    await s.play()
    expectInSync(4)
  })

  it('gerar de novo tocando: entra o novo no lugar, com o volume que a pessoa deu, e o envio do velho não rouba o lugar', async () => {
    const s = await loaded()
    await s.make(CLICK_ID, 'click_1.wav')
    await settle()
    act(() => s.now().setMix(CLICK_ID, { volume: 0.25 }))
    await s.play()
    clock(3)
    await s.make(CLICK_ID, 'click_2.wav')
    await settle()
    expect(s.now().stems.filter((x) => x.id === CLICK_ID)).toHaveLength(1)
    expect(s.now().mix[CLICK_ID].volume).toBe(0.25)
    expectInSync(4)
    const [velho, novo] = cloud.uploads
    novo.done()
    await settle()
    velho.done()
    await settle(60_000)
    expect(s.stem(CLICK_ID)!.url).toBe(novo.url)
    expect(device.local.size).toBe(0)
  })

  it('com as outras faixas ainda descendo, o canal local passa na frente da fila', async () => {
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    const s = open()
    await settle()
    await s.make(CLICK_ID, 'click_1.wav')
    drums.open()
    await settle()
    expect(device.fetched).toEqual([stemUrl('drums'), 'blob:local/1', stemUrl('bass'), stemUrl('vocals')])
  })

  it('na internet lenta, o canal que já subiu e ainda espera a vez carrega do endereço novo', async () => {
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    const s = open()
    await settle()
    await s.make(CLICK_ID, 'click_1.wav')
    cloud.uploads[0].done()
    // O endereço local já foi solto quando a vez dele chega.
    await settle(60_000)
    expect(device.local.size).toBe(0)
    drums.open()
    await settle()
    expect(s.now().audio.status).toEqual({ drums: 'pronta', bass: 'pronta', vocals: 'pronta', [CLICK_ID]: 'pronta' })
  })
})

describe('depois de a tela fechar', () => {
  it('o envio que termina avisa quem grava a separação; o que falha, não', async () => {
    const s = await loaded()
    await s.make(CLICK_ID, 'click_1.wav')
    await s.make(GUIDE_ID, 'voz_guia_1.wav')
    s.close()
    expect(device.local.size).toBe(0)
    cloud.uploads[0].done()
    cloud.uploads[1].fail()
    await settle()
    expect(s.late.mock.calls).toEqual([[CLICK_ID, 'click_1.wav', cloud.uploads[0].url]])
  })

  it('o canal que fica pronto depois não entra, não sobe e não deixa endereço local', async () => {
    const s = await loaded()
    const { putGenerated } = s.now()
    s.close()
    putGenerated(GUIDE_ID, audioFile(), 'voz_guia_1.wav')
    await settle()
    expect(cloud.uploads).toHaveLength(0)
    expect(device.local.size).toBe(0)
    expect(device.openContexts()).toHaveLength(0)
  })
})

describe('a onda e a miniatura', () => {
  it('cada faixa ganha a onda quando o áudio chega, e a miniatura é feita uma vez só', async () => {
    const src = separation()
    for (const x of src.stems) if (x.id !== 'bass') delete x.thumb
    const bass = gate()
    device.held.set(stemUrl('bass'), bass)
    const s = await loaded(src)
    expect(Object.keys(s.now().peaks)).toEqual(['drums'])
    bass.open()
    await settle()
    expect(Object.keys(s.now().peaks).sort()).toEqual(['bass', 'drums', 'vocals'])
    expect(s.stem('drums')!.thumb).toBe(thumbOf(s.now().peaks.drums))
    expect(thumbValues(s.stem('vocals')!.thumb)).toHaveLength(120)
    // A que já tinha fica como estava: não há o que gravar de novo.
    expect(s.stem('bass')!.thumb).toBe('AAAA')
  })

  it('abrir com todas as miniaturas não muda nada do que se grava', async () => {
    const s = open()
    const first = s.now().stems
    await settle(5000)
    expect(Object.keys(s.now().peaks)).toHaveLength(3)
    expect(s.now().stems).toBe(first)
  })

  it('o click trocado ganha a onda do novo', async () => {
    const s = await loaded()
    await s.make(CLICK_ID, 'click_1.wav', audioFile(20))
    await settle()
    expect(s.now().peaks[CLICK_ID].max).toHaveLength(20 * 100)
    await s.make(CLICK_ID, 'click_2.wav', audioFile(12))
    await settle()
    expect(s.now().peaks[CLICK_ID].max).toHaveLength(12 * 100)
    expect(s.stem(CLICK_ID)!.thumb).toBeTruthy()
  })
})

describe('sair', () => {
  it('para o som, cancela o que está descendo, fecha o áudio e solta os endereços locais', async () => {
    const vocals = gate()
    device.held.set(stemUrl('vocals'), vocals)
    const s = await loaded()
    await s.make(CLICK_ID, 'click_1.wav')
    await s.play()
    expect(device.sounding().length).toBeGreaterThan(0)
    s.close()
    expect(device.contexts.length).toBeGreaterThan(0)
    expect(device.openContexts()).toHaveLength(0)
    expect(device.local.size).toBe(0)
    const downloads = device.fetched.length
    vocals.open()
    await settle(60_000)
    expect(device.fetched).toHaveLength(downloads)
    expect(device.openContexts()).toHaveLength(0)
  })

  it('abrir e fechar duas vezes à toa (StrictMode): carrega, toca em um áudio só e solta tudo', async () => {
    const s = await loaded(undefined, { strict: true })
    expect(Object.values(s.now().audio.status)).toEqual(Array(3).fill('pronta'))
    expect(s.now().audio.duration).toBe(20)
    expect(Object.keys(s.now().peaks)).toHaveLength(3)
    expect(device.openContexts()).toHaveLength(1)
    await s.play()
    await s.make(CLICK_ID, 'click_1.wav')
    await settle()
    expectInSync(4)
    cloud.uploads[0].done()
    await settle()
    expect(s.late).not.toHaveBeenCalled()
    expect(s.stem(CLICK_ID)!.url).toBe(cloud.uploads[0].url)
    s.close()
    await settle(60_000)
    expect(device.openContexts()).toHaveLength(0)
    expect(device.local.size).toBe(0)
  })
})
