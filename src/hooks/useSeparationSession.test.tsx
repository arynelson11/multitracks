// @vitest-environment jsdom
// A separação aberta inteira (plano de 2026-12-20): faixas, click, voz guia, arquivos e gravação juntos,
// com o motor, o analista e as ondas de verdade sobre um aparelho de mentira. O que cada peça faz sozinha
// está nos testes dela (src/hooks/separation); aqui é o que só aparece com todas ligadas.
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { CloudPublishInput } from '../lib/separation/cloudPublish'
import { mergeSeparation } from '../lib/separation/mergeSeparation'
import { CLICK_ID, GUIDE_ID } from '../lib/separation/tracks'
import type { SeparationRequest, SeparationResponse } from '../workers/separationWorker'
import { audioFile, cue, FakeCloud, FakeDevice, gate, separation, stemUrl } from './separation/separationTestKit'
import type { SaveSeparation } from './separation/useSeparationSave'
import type { SavedSeparation } from './useSeparationLibrary'
import { useSeparationSession, type SeparationSource } from './useSeparationSession'

const r2 = vi.hoisted(() => ({ uploadToR2: vi.fn() }))
const synth = vi.hoisted(() => ({ generateSeparatorClick: vi.fn() }))
const voice = vi.hoisted(() => ({ renderVoiceGuideWav: vi.fn() }))
const nuvem = vi.hoisted(() => ({ publishToCloud: vi.fn() }))
vi.mock('../lib/r2', () => r2)
vi.mock('../lib/separation/separatorClick', async (orig) => ({ ...(await orig<typeof import('../lib/separation/separatorClick')>()), ...synth }))
vi.mock('../lib/separation/voiceGuide', async (orig) => ({ ...(await orig<typeof import('../lib/separation/voiceGuide')>()), ...voice }))
vi.mock('../lib/separation/cloudPublish', async (orig) => ({ ...(await orig<typeof import('../lib/separation/cloudPublish')>()), ...nuvem }))

/** O Worker responde sozinho: a medida sai no BPM pedido, ou em 98,4 quando é do zero. */
const fake = vi.hoisted(() => {
  class FakeWorker {
    static all: FakeWorker[] = []
    static answers = true
    readonly asked: SeparationRequest[] = []
    onmessage: ((e: { data: SeparationResponse }) => void) | null = null
    terminated = false
    constructor() { FakeWorker.all.push(this) }
    postMessage(r: SeparationRequest) {
      this.asked.push(r)
      if (!FakeWorker.answers) return
      queueMicrotask(() => {
        if (r.kind === 'grade') this.onmessage?.({ data: { id: r.id, kind: 'grade', grid: { bpm: r.nearBpm ?? 98.4, firstBeat: 0.25, downbeat: 0, confidence: 0.9 } } })
      })
    }
    terminate() { this.terminated = true }
  }
  return { FakeWorker }
})
vi.mock('../workers/separationWorker?worker&inline', () => ({ default: fake.FakeWorker }))
const { FakeWorker } = fake

let device: FakeDevice
let cloud: FakeCloud
let save: Mock<SaveSeparation>
/** A biblioteca: o registro de cada separação, como ela abriu e como cada gravação deixou. */
let library: Map<string, SavedSeparation>
let last = ''
const saved = (): SavedSeparation => library.get(last)!
const keep = (s: SavedSeparation) => { last = s.id; library.set(s.id, s) }
const savedUrls = () => Object.fromEntries(saved().stems.map((s) => [s.id, s.url]))

beforeEach(() => {
  vi.useFakeTimers()
  device = new FakeDevice()
  cloud = new FakeCloud()
  library = new Map()
  // Como a de verdade: com a base, entra só o que mudou, por cima do registro de agora.
  save = vi.fn<SaveSeparation>(async ({ base, ...d }) => {
    const entry = { ...d, id: d.id ?? 'sep_criada_pela_biblioteca', createdAt: d.createdAt ?? 0 }
    const now = library.get(entry.id)
    keep(base && now ? mergeSeparation(base, entry, now) : entry)
    return entry.id
  })
  FakeWorker.all.length = 0
  FakeWorker.answers = true
  for (const m of [r2.uploadToR2, synth.generateSeparatorClick, voice.renderVoiceGuideWav, nuvem.publishToCloud]) m.mockReset()
  r2.uploadToR2.mockImplementation(cloud.upload)
  synth.generateSeparatorClick.mockImplementation(async () => device.createObjectURL(audioFile()))
  voice.renderVoiceGuideWav.mockImplementation(async () => audioFile())
  nuvem.publishToCloud.mockResolvedValue(undefined)
  vi.stubGlobal('Worker', FakeWorker)
  vi.stubGlobal('AudioContext', device.Context)
  vi.stubGlobal('fetch', device.fetch)
  URL.createObjectURL = device.createObjectURL
  URL.revokeObjectURL = device.revokeObjectURL
  localStorage.clear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(async () => { cleanup(); cloud.close(); await vi.advanceTimersByTimeAsync(0); vi.useRealTimers(); vi.unstubAllGlobals() })

const settle = (ms = 50) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
interface Opening { autoDetect?: boolean; isAdmin?: boolean; strict?: boolean }
function open(source: SeparationSource = separation(), o: Opening = {}) {
  if (source.id && !library.has(source.id)) keep({ ...source, id: source.id })
  const hook = renderHook(
    () => useSeparationSession(source, { userId: 'u1', isAdmin: o.isAdmin ?? false, autoDetect: o.autoDetect ?? true, saveSeparation: save }),
    o.strict ? { wrapper: StrictMode } : {},
  )
  return { now: () => hook.result.current, close: () => hook.unmount() }
}
async function loaded(source?: SeparationSource, o?: Opening) {
  const s = open(source, o)
  await settle()
  return s
}
/** Fechou: nenhum áudio, Worker nem endereço local fica pra trás. */
function expectNothingLeft() {
  expect(device.openContexts()).toHaveLength(0)
  expect(FakeWorker.all.filter((w) => !w.terminated)).toHaveLength(0)
  expect(device.local.size).toBe(0)
}

describe('abrir', () => {
  it('mede sozinha e grava o BPM achado, com a data da separação', async () => {
    const src = separation(undefined, { bpm: '120' })
    const s = await loaded(src)
    expect(s.now().click).toMatchObject({ bpm: '98.4', bpmKnown: true })
    expect(s.now().save.state).toBe('salvando')
    await settle(800)
    expect(save).toHaveBeenCalledTimes(1)
    expect(saved()).toMatchObject({ id: 'sep_1', createdAt: src.createdAt, bpm: '98.4' })
    expect(s.now().save.state).toBe('salvo')
  })

  it('no Livre não mede nem grava nada só por abrir', async () => {
    const s = await loaded(separation(undefined, { bpm: '120' }), { autoDetect: false })
    await settle(10_000)
    expect(FakeWorker.all).toHaveLength(0)
    expect(save).not.toHaveBeenCalled()
    expect(s.now().click.bpmKnown).toBe(false)
  })

  it('a miniatura das faixas é gravada uma vez; ao reabrir não há o que gravar', async () => {
    const src = separation()
    for (const x of src.stems) delete x.thumb
    const s = await loaded(src)
    await settle(5000)
    expect(save).toHaveBeenCalledTimes(1)
    const { stems } = saved()
    expect(stems.every((x) => x.thumb)).toBe(true)
    s.close()
    await settle()
    save.mockClear()
    await loaded(separation(undefined, { stems }))
    await settle(5000)
    expect(save).not.toHaveBeenCalled()
  })

  it('nome, artista, tom e mixer mudados vão na gravação', async () => {
    const s = await loaded()
    act(() => s.now().setMeta({ songName: 'Outro Nome' }))
    act(() => s.now().setMeta({ artist: 'Outra Banda', songKey: 'A' }))
    act(() => s.now().tracks.setMix('vocals', { volume: 0.5, muted: true }))
    await settle(800)
    expect(saved()).toMatchObject({ songName: 'Outro Nome', artist: 'Outra Banda', songKey: 'A', bpm: '98' })
    expect(saved().stems.find((x) => x.id === 'vocals')!.state).toEqual({ volume: 0.5, pan: 0, muted: true, soloed: false })
    // Os nomes gravados não mudam: a tela é que mostra "Voz" pra quem foi gravada "Vocais".
    expect(saved().stems.map((x) => x.name).sort()).toEqual(['Baixo', 'Bateria', 'Vocais'])
  })
})

describe('os canais gerados', () => {
  it('o click só vai pra separação guardada com o endereço da nuvem, com o volume dele', async () => {
    const s = await loaded()
    await act(async () => { await s.now().click.generate() })
    await settle(800)
    expect(save).not.toHaveBeenCalled()
    cloud.uploads[0].done()
    await settle()
    await settle(800)
    expect(savedUrls()[CLICK_ID]).toBe(cloud.uploads[0].url)
    expect(saved().stems.find((x) => x.id === CLICK_ID)).toMatchObject({ name: 'Metrônomo', state: { volume: 0.8 }, thumb: expect.any(String) })
  })

  it('o envio que falha não põe endereço local na separação guardada, nem ao sair', async () => {
    const s = await loaded()
    await act(async () => { await s.now().click.generate() })
    cloud.uploads[0].fail()
    await settle(5000)
    s.close()
    await settle()
    expect(save.mock.calls.flatMap(([d]) => d.stems).filter((x) => x.url.startsWith('blob:'))).toEqual([])
    expect(saved().stems).toHaveLength(3)
  })

  it('sair com o click e a voz guia ainda subindo: os dois entram na separação quando terminam', async () => {
    const src = separation(undefined, { voiceCues: [cue('a', 2.25)] })
    const s = await loaded(src)
    await act(async () => { await s.now().click.generate() })
    await act(async () => { await s.now().guide.commit() })
    s.close()
    await settle()
    expect(saved().stems).toHaveLength(3)
    cloud.uploads[0].done()
    await settle(3000)
    cloud.uploads[1].done()
    await settle()
    expect(savedUrls()).toMatchObject({ [CLICK_ID]: cloud.uploads[0].url, [GUIDE_ID]: cloud.uploads[1].url })
    expect(saved()).toMatchObject({ id: 'sep_1', createdAt: src.createdAt, voiceCues: src.voiceCues })
    expectNothingLeft()
  })

  /** O que a lista entrega pra abrir de novo: o último registro gravado. */
  const reopened = () => loaded({ ...separation(), ...saved() } as SeparationSource)

  it('sair e reabrir antes de o click e a voz guia terminarem de subir: eles continuam lá, e ficam gravados quando sobem', async () => {
    const first = await loaded(separation(undefined, { voiceCues: [cue('a', 2.25)] }))
    await act(async () => { await first.now().click.generate() })
    await act(async () => { await first.now().guide.commit() })
    act(() => first.now().tracks.setMix(CLICK_ID, { volume: 0.25 }))
    first.close()
    await settle()
    expect(saved().stems).toHaveLength(3)
    const again = await reopened()
    expect(again.now().tracks.stems.map((x) => x.id)).toEqual([CLICK_ID, GUIDE_ID, 'drums', 'bass', 'vocals'])
    expect(again.now().tracks.audio.status[CLICK_ID]).toBe('pronta')
    expect(again.now().tracks.mix[CLICK_ID].volume).toBe(0.25)
    expect(again.now().guide.pending).toBe(false)
    act(() => again.now().setMeta({ songName: 'Nome Novo' }))
    for (const up of cloud.uploads) up.done()
    await settle()
    await settle(800)
    expect(savedUrls()).toMatchObject({ [CLICK_ID]: cloud.uploads[0].url, [GUIDE_ID]: cloud.uploads[1].url })
    expect(saved()).toMatchObject({ songName: 'Nome Novo', createdAt: separation().createdAt })
    expect(cloud.uploads).toHaveLength(2)
    again.close()
    await settle(60_000)
    expectNothingLeft()
    // Uma vez gravado, reabrir usa o registro.
    expect((await reopened()).now().tracks.stems[0].url).toBe(cloud.uploads[0].url)
  })

  it('reabrir e sair de novo antes de subir: quem grava é a última tela, com o que mudou nela', async () => {
    const first = await loaded()
    await act(async () => { await first.now().click.generate() })
    first.close()
    await settle()
    const again = await reopened()
    act(() => again.now().setMeta({ songName: 'Nome Novo' }))
    again.close()
    await settle()
    cloud.uploads[0].done()
    await settle()
    expect(saved().songName).toBe('Nome Novo')
    expect(savedUrls()[CLICK_ID]).toBe(cloud.uploads[0].url)
    expectNothingLeft()
  })

  it('na tela reaberta, o click que a pessoa faz de novo vale mais que o que ainda subia', async () => {
    const first = await loaded()
    await act(async () => { await first.now().click.generate() })
    first.close()
    await settle()
    const again = await reopened()
    await settle(10)
    await act(async () => { await again.now().click.generate() })
    cloud.uploads[1].done()
    await settle()
    cloud.uploads[0].done()
    await settle()
    await settle(800)
    expect(savedUrls()[CLICK_ID]).toBe(cloud.uploads[1].url)
  })

  it('reabrir com um canal já gravado e outro ainda subindo: os dois estão lá, um de cada', async () => {
    const src = separation(['metronome', 'vocals', 'drums', 'bass'], { voiceCues: [cue('a', 2.25)] })
    const first = await loaded(src)
    // Dois clicks seguidos: os dois envios ficam no ar, e vale o último.
    await act(async () => { await first.now().click.generate() })
    await settle(10)
    await act(async () => { await first.now().click.generate() })
    await act(async () => { await first.now().guide.commit() })
    const { key } = first.now().tracks.stems[0]
    first.close()
    const generated = (s: ReturnType<typeof open>) => s.now().tracks.stems.filter((x) => x.id === CLICK_ID || x.id === GUIDE_ID).map((x) => [x.id, x.key])
    // A lista ainda com o registro de antes (o click velho, já na nuvem).
    const stale = await loaded(src)
    expect(generated(stale)).toEqual([[CLICK_ID, key], [GUIDE_ID, expect.any(String)]])
    stale.close()
    cloud.uploads[1].done()
    await settle()
    const again = await reopened()
    expect(generated(again)).toEqual([[CLICK_ID, key], [GUIDE_ID, expect.any(String)]])
    expect(again.now().tracks.stems.slice(0, 2).map((x) => x.url)).toEqual([cloud.uploads[1].url, expect.stringMatching(/^blob:/)])
  })

  it('o envio que falha depois de fechar não volta numa próxima abertura', async () => {
    const first = await loaded()
    await act(async () => { await first.now().click.generate() })
    first.close()
    cloud.uploads[0].fail()
    await settle()
    expect((await reopened()).now().click.hasClick).toBe(false)
  })

  it('a separação como está agora (pra levar pro Multitracks) tem o mixer e os canais locais', async () => {
    const s = await loaded()
    await act(async () => { await s.now().click.generate() })
    act(() => s.now().tracks.setMix('bass', { pan: -0.5 }))
    const now = s.now().current()
    expect(now).toMatchObject({ id: 'sep_1', songName: 'Canção de Teste', createdAt: separation().createdAt, bpm: '98' })
    expect(now.stems.map((x) => x.id)).toEqual([CLICK_ID, 'drums', 'bass', 'vocals'])
    expect(now.stems[0]).toMatchObject({ url: expect.stringMatching(/^blob:/), state: { volume: 0.8 } })
    expect(now.stems[2].state).toEqual({ volume: 1, pan: -0.5, muted: false, soloed: false })
  })
})

describe('recém-feita que não gravou', () => {
  it('é gravada com a identidade que a tela usa, e o ajuste do click volta ao reabrir por ela', async () => {
    save.mockResolvedValueOnce(null)
    const s = await loaded(separation(undefined, { id: null, bpm: '120' }), { autoDetect: false })
    expect(s.now().click.bpmKnown).toBe(false)
    act(() => s.now().click.setBpm('120'))
    act(() => s.now().click.setMeter('6/8'))
    act(() => s.now().click.moveOne(1))
    act(() => s.now().click.nudge(-10))
    await settle(800)
    expect(s.now().save).toMatchObject({ state: 'falhou', saved: false })
    await act(async () => { await s.now().save.now() })
    expect(s.now().save).toMatchObject({ state: 'salvo', saved: true })
    const { id } = s.now().save
    expect(s.now().current().id).toBe(id)
    s.close()
    await settle()
    expect(new Set(save.mock.calls.map(([d]) => d.id))).toEqual(new Set([id]))
    const again = open(separation(undefined, { id, bpm: saved().bpm }), { autoDetect: false })
    expect(again.now().click).toMatchObject({ meter: '6/8', shift: 1, offsetMs: -10, bpm: '120', bpmKnown: true })
  })
})

describe('recém-feita, com o click ainda subindo', () => {
  it('sair e reabrir pela lista, já com a id gravada, também continua com ele', async () => {
    const s = await loaded(separation(undefined, { id: null }))
    await settle(800)
    await act(async () => { await s.now().click.generate() })
    s.close()
    await settle()
    const again = await loaded({ ...separation(), ...saved() } as SeparationSource)
    expect(again.now().click.hasClick).toBe(true)
    cloud.uploads[0].done()
    await settle()
    await settle(800)
    expect(savedUrls()[CLICK_ID]).toBe(cloud.uploads[0].url)
  })
})

describe('publicar', () => {
  const sent = () => nuvem.publishToCloud.mock.calls.at(-1)![0] as CloudPublishInput
  const publish = async (s: ReturnType<typeof open>) => { let ok: boolean | undefined; await act(async () => { ok = await s.now().publish() }); return ok }

  it('a voz guia que ainda não virou canal vai junto, misturada na hora; e o que mudou é gravado sem esperar', async () => {
    const s = await loaded(separation(undefined, { voiceCues: [cue('a', 2.25)] }))
    act(() => s.now().setMeta({ artist: 'Outra Banda' }))
    expect(await publish(s)).toBe(true)
    expect(sent()).toMatchObject({ songName: 'Canção de Teste', artist: 'Outra Banda', songKey: 'G', bpm: 98, userId: 'u1', isGlobal: false })
    expect(sent().stems.map((x) => x.id)).toEqual(['drums', 'bass', 'vocals'])
    expect(await sent().voiceGuide!()).toBeInstanceOf(Blob)
    expect(voice.renderVoiceGuideWav).toHaveBeenCalledWith([expect.objectContaining({ id: 'a' })], 20, expect.any(Function))
    expect(saved().artist).toBe('Outra Banda')
  })

  it('com o canal pronto ele vai como faixa, uma vez só; sem marcação não há voz guia', async () => {
    const s = await loaded(separation(undefined, { voiceCues: [cue('a', 2.25)] }))
    await act(async () => { await s.now().guide.commit() })
    await publish(s)
    expect(sent().stems.map((x) => x.id)).toEqual([GUIDE_ID, 'drums', 'bass', 'vocals'])
    expect(sent().voiceGuide).toBeNull()
    const plain = await loaded(separation(undefined, { id: 'sep_2' }))
    await publish(plain)
    expect(sent().voiceGuide).toBeNull()
  })

  it('sem nome não publica nem grava; se a nuvem falha, também não', async () => {
    const s = await loaded()
    act(() => s.now().setMeta({ songName: ' ' }))
    expect(await publish(s)).toBe(false)
    expect(nuvem.publishToCloud).not.toHaveBeenCalled()
    act(() => s.now().setMeta({ songName: 'Canção de Teste' }))
    nuvem.publishToCloud.mockRejectedValueOnce(new Error('HTTP 500'))
    expect(await publish(s)).toBe(false)
    expect(s.now().files.cloud.message).toBeTruthy()
    expect(save).not.toHaveBeenCalled()
  })

  it.each([[true, true], [false, false]])('pra todos os usuários, só o admin (%s)', async (isAdmin, isGlobal) => {
    const s = await loaded(undefined, { isAdmin })
    act(() => s.now().files.setCloud({ publishGlobal: true }))
    await publish(s)
    expect(sent().isGlobal).toBe(isGlobal)
  })
})

describe('sair e abrir', () => {
  it('sair no meio da medida solta o áudio, o Worker e os endereços, e nada volta a acontecer', async () => {
    FakeWorker.answers = false
    const s = await loaded(separation(undefined, { bpm: '120' }))
    expect(FakeWorker.all[0].asked).toHaveLength(1)
    await act(async () => { await s.now().tracks.engine.play() })
    act(() => { void s.now().click.generate() })
    await settle()
    s.close()
    await settle(60_000)
    expectNothingLeft()
    expect(synth.generateSeparatorClick).not.toHaveBeenCalled()
    // Nada mudou: o registro fica como estava.
    expect(save).not.toHaveBeenCalled()
    // Sair não é erro: nada aparece no registro.
    expect(console.error).not.toHaveBeenCalled()
    expect(console.warn).not.toHaveBeenCalled()
  })

  it('sair com a voz guia de uma publicação esperando a música: ela não fica presa pela metade', async () => {
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    const s = await loaded(separation(undefined, { voiceCues: [cue('a', 2.25)] }))
    let mixed: Blob | null | undefined
    act(() => { void s.now().guide.render().then((b) => { mixed = b }) })
    await settle()
    expect(mixed).toBeUndefined()
    s.close()
    await settle()
    expect(mixed).toBeInstanceOf(Blob)
  })

  it.each([['guardada', 'sep_1'], ['recém-feita que não gravou', null]])('abrir e fechar duas vezes à toa (StrictMode), %s: tudo funciona, uma separação só', async (_, id) => {
    const s = await loaded(separation(undefined, { id, bpm: '120', voiceCues: [cue('a', 2.25)] }), { strict: true })
    expect(Object.values(s.now().tracks.audio.status)).toEqual(Array(3).fill('pronta'))
    expect(device.openContexts()).toHaveLength(1)
    expect(s.now().click.bpm).toBe('98.4')
    expect(FakeWorker.all.filter((w) => !w.terminated)).toHaveLength(1)
    await act(async () => { await s.now().tracks.engine.play() })
    await act(async () => { await s.now().click.generate() })
    act(() => s.now().click.nudge(10))
    await settle(800)
    expect(synth.generateSeparatorClick).toHaveBeenCalledTimes(2)
    cloud.uploads[1].done()
    await settle()
    await settle(800)
    expect(s.now().save).toMatchObject({ state: 'salvo', saved: true })
    expect(device.sounding()).toHaveLength(4)
    s.close()
    await settle(60_000)
    expectNothingLeft()
    expect(savedUrls()[CLICK_ID]).toBe(cloud.uploads[1].url)
    expect(new Set(save.mock.calls.map(([d]) => d.id)).size).toBe(1)
    for (const [d] of save.mock.calls) expect(d.createdAt).toBe(separation().createdAt)
  })

  it('abrir uma guardada no StrictMode não a deixa com mudança por gravar', async () => {
    const s = await loaded(undefined, { strict: true })
    expect(s.now().save.state).toBe('salvo')
  })
})
