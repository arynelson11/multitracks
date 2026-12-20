// @vitest-environment jsdom
// O BPM, a grade e o click da separação aberta (plano de 2026-12-20): quando mede sozinha, o que cada
// botão faz, o click refeito uma vez só depois de 600 ms (e só se existe), o mais novo valendo, o que
// fica guardado no aparelho e a prévia do som. As faixas e o motor são os de verdade.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { BPM_COPY } from '../../components/separation/toolsCopy'
import { getClickSampleUrl, isClickAvailable } from '../../lib/clickLibrary'
import type { generateSeparatorClick } from '../../lib/separation/separatorClick'
import { CLICK_ID } from '../../lib/separation/tracks'
import { nodesOf } from '../../test/fakeAudio'
import { audioFile, FakeAnalyst, FakeCloud, FakeDevice, gate, separation, stemUrl } from './separationTestKit'
import { useSeparationClick, type SeparationClick } from './useSeparationClick'
import { useSeparationTracks, type SeparationSource } from './useSeparationTracks'

const r2 = vi.hoisted(() => ({ uploadToR2: vi.fn() }))
const synth = vi.hoisted(() => ({ generateSeparatorClick: vi.fn() }))
vi.mock('../../lib/r2', () => r2)
vi.mock('../../lib/separation/separatorClick', async (orig) => ({ ...(await orig<typeof import('../../lib/separation/separatorClick')>()), ...synth }))

type ClickInput = Parameters<typeof generateSeparatorClick>[0]
interface Synthesis { input: ClickInput; done(): void; fail(): void }

let device: FakeDevice
let cloud: FakeCloud
let analyst: FakeAnalyst
/** Os clicks pedidos ao gerador, na ordem. */
let made: Synthesis[]
/** Falso: cada click só fica pronto quando o teste manda. */
let instant: boolean

beforeEach(() => {
  vi.useFakeTimers()
  device = new FakeDevice()
  cloud = new FakeCloud()
  analyst = new FakeAnalyst()
  made = []
  instant = true
  r2.uploadToR2.mockImplementation(cloud.upload)
  synth.generateSeparatorClick.mockImplementation((input: ClickInput) => new Promise<string>((ok, no) => {
    const s = { input, done: () => ok(device.createObjectURL(audioFile())), fail: () => no(new Error('a amostra não chegou')) }
    made.push(s)
    if (instant) s.done()
  }))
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
/** Sem BPM: na separação, "120" quer dizer sem valor. */
const noBpm = (ids?: string[]) => separation(ids, { bpm: '120' })
const withClick = (over: Partial<SeparationSource> = {}) => separation(['metronome', 'vocals', 'drums', 'bass'], over)
/** Mede sempre no BPM pedido, com o primeiro tempo em 0,25 s. */
const measuresFine = () => { analyst.answer = (c) => ({ bpm: c.near ?? 98.4 }) }

function open(source: SeparationSource = separation(), autoDetect = true) {
  const hook = renderHook(() => {
    const tracks = useSeparationTracks(source, { userId: 'u1', onLateUpload: () => {} })
    return { tracks, click: useSeparationClick({ sepId: source.id!, initialBpm: source.bpm, tracks, analyst, autoDetect }) }
  })
  const click = () => hook.result.current.click
  return {
    click, tracks: () => hook.result.current.tracks, close: () => hook.unmount(),
    /** Um toque da pessoa. */
    touch: (f: (c: SeparationClick) => void) => act(() => { f(click()) }),
    start: (what: 'generate' | 'detect') => { let end: unknown; act(() => { void Promise.resolve(click()[what]()).then((r) => { end = r ?? 'fim' }) }); return () => end },
  }
}
async function loaded(source?: SeparationSource, autoDetect?: boolean) {
  const s = open(source, autoDetect)
  await settle()
  return s
}

describe('medir sozinha', () => {
  it('sem a detecção no plano e sem BPM guardado, não mede: a régua conta o tempo do relógio', async () => {
    const s = await loaded(noBpm(), false)
    await settle(10_000)
    expect(analyst.grids).toHaveLength(0)
    expect(s.click()).toMatchObject({ bpm: '120', bpmKnown: false, grid: null })
  })

  it('com a detecção, mede do zero quando a bateria termina de chegar, uma vez', async () => {
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    device.seconds.set(stemUrl('drums'), 18)
    const s = await loaded(noBpm())
    await settle(5000)
    expect(analyst.grids).toHaveLength(0)
    drums.open()
    await settle()
    expect(analyst.grids).toMatchObject([{ near: undefined, beats: 4, seconds: 18 }])
    expect(s.click()).toMatchObject({ bpmKnown: false, grid: null })
    analyst.grids[0].ok()
    await settle(10_000)
    expect(s.click()).toMatchObject({ bpm: '98.4', bpmKnown: true, info: '', grid: { bpm: 98.4, beatsPerBar: 4, firstBar: 0.25 } })
    expect(analyst.grids).toHaveLength(1)
  })

  it('com BPM guardado mede perto dele, também sem a detecção no plano, e o BPM da pessoa não muda', async () => {
    const s = await loaded(separation(), false)
    expect(analyst.grids).toMatchObject([{ near: 98, beats: 4 }])
    expect(s.click().bpmKnown).toBe(true)
    analyst.grids[0].ok({ bpm: 97.9 })
    await settle(10_000)
    expect(s.click()).toMatchObject({ bpm: '98', grid: { bpm: 97.9, firstBar: 0.25 } })
    expect(analyst.grids).toHaveLength(1)
  })

  it('separação de antes desta tela, com o click já feito em 120: o 120 é o BPM dela, e medir não troca', async () => {
    const s = await loaded(withClick({ bpm: '120' }))
    expect(s.click().bpmKnown).toBe(true)
    expect(analyst.grids).toMatchObject([{ near: 120 }])
    // A bateria até parece 98 se medida do zero: o click que toca nela está em 120.
    analyst.grids[0].ok({ bpm: 119.96 })
    await settle(10_000)
    expect(s.click()).toMatchObject({ bpm: '120', grid: { bpm: 119.96 } })
    expect(made).toHaveLength(0)
  })

  it('pulso pouco claro: continua sem BPM, com a régua no tempo do relógio, e não fica medindo de novo', async () => {
    analyst.answer = () => ({ bpm: 87.3, confidence: 0.05 })
    const s = await loaded(noBpm())
    await settle(10_000)
    expect(s.click()).toMatchObject({ bpm: '120', bpmKnown: false, grid: null })
    expect(analyst.grids).toHaveLength(1)
  })

  it('a conta que quebra não muda nada nem se repete; o BPM que a pessoa põe depois é medido', async () => {
    const s = await loaded(noBpm())
    analyst.grids[0].no()
    await settle(10_000)
    expect(s.click()).toMatchObject({ bpm: '120', bpmKnown: false, grid: null })
    expect(analyst.grids).toHaveLength(1)
    s.touch((c) => c.setBpm('100'))
    await settle(1000)
    expect(analyst.grids.at(-1)).toMatchObject({ near: 100 })
  })

  it('música de 120 medida de verdade tem BPM, e trocar o compasso não derruba a régua', async () => {
    analyst.answer = () => ({ bpm: 120 })
    const s = await loaded(noBpm())
    expect(s.click()).toMatchObject({ bpm: '120', bpmKnown: true, grid: { bpm: 120, firstBar: 0.25 } })
    s.touch((c) => c.setMeter('3/4'))
    expect(s.click()).toMatchObject({ bpmKnown: true, grid: { bpm: 120, beatsPerBar: 3 } })
  })

  it('120 guardado quer dizer sem valor; 120 digitado vale, e continua valendo ao reabrir', async () => {
    const s = await loaded(noBpm(), false)
    s.touch((c) => c.setBpm('120'))
    expect(s.click()).toMatchObject({ bpmKnown: true, grid: { bpm: 120, beatsPerBar: 4, firstBar: 0 } })
    await settle(1000)
    expect(analyst.grids).toMatchObject([{ near: 120 }])
    s.close()
    expect((await loaded(noBpm(), false)).click().bpmKnown).toBe(true)
  })
})

describe('o BPM', () => {
  it.each<[string, string, (c: SeparationClick) => void, string]>([
    ['digitado', '98', (c) => c.setBpm('110'), '110'],
    ['digitado com vírgula', '98', (c) => c.setBpm('92,5'), '92.5'],
    ['digitado baixo demais', '98', (c) => c.setBpm('12'), '40'],
    ['digitado alto demais', '98', (c) => c.setBpm('999'), '300'],
    ['apagado', '98', (c) => c.setBpm(''), '120'],
    ['mais', '98.4', (c) => c.step(1), '99'],
    ['menos', '98.4', (c) => c.step(-1), '97'],
    ['2x', '98.4', (c) => c.scale(2), '196.8'],
    ['metade', '98.4', (c) => c.scale(0.5), '49.2'],
    ['2x no teto', '200', (c) => c.scale(2), '300'],
  ])('%s', async (_, from, action, to) => {
    const s = await loaded(separation(undefined, { bpm: from }))
    s.touch(action)
    expect(s.click()).toMatchObject({ bpm: to, bpmKnown: true })
  })

  it('Tap: a média das batidas, a partir da segunda', async () => {
    const s = await loaded()
    s.touch((c) => c.tap())
    expect(s.click().bpm).toBe('98')
    for (let i = 0; i < 4; i++) { await settle(600); s.touch((c) => c.tap()) }
    expect(s.click().bpm).toBe('100')
  })

  it('Tap: depois de uma pausa começa outra contagem, como no Metrônomo do palco', async () => {
    const s = await loaded()
    for (let i = 0; i < 4; i++) { s.touch((c) => c.tap()); await settle(600) }
    expect(s.click().bpm).toBe('100')
    await settle(20_000)
    s.touch((c) => c.tap())
    expect(s.click().bpm).toBe('100')
    await settle(500)
    s.touch((c) => c.tap())
    expect(s.click().bpm).toBe('120')
  })

  it('mudar apaga a frase da última detecção', async () => {
    measuresFine()
    const s = await loaded()
    await act(() => s.click().detect())
    expect(s.click().info).not.toBe('')
    s.touch((c) => c.step(1))
    expect(s.click().info).toBe('')
  })
})

describe('compasso, acento, o 1 e o ajuste fino', () => {
  it('trocar o compasso mede com ele e devolve o 1 pro lugar; até a conta chegar, o 1 fica onde estava', async () => {
    const s = await loaded()
    analyst.grids[0].ok({ bpm: 120, firstBeat: 0.5, downbeat: 1 })
    await settle()
    s.touch((c) => c.moveOne(1))
    s.touch((c) => c.setMeter('3/4'))
    expect(s.click()).toMatchObject({ meter: '3/4', shift: 0, grid: { beatsPerBar: 3, firstBar: expect.closeTo(1, 6) } })
    await settle(1000)
    expect(analyst.grids).toMatchObject([{ beats: 4 }, { beats: 3, near: 98 }])
    analyst.grids[1].ok({ bpm: 120, firstBeat: 0.5, downbeat: 2 })
    await settle()
    expect(s.click().grid).toMatchObject({ beatsPerBar: 3, firstBar: 0 })
  })

  it('mover o 1 anda um tempo por vez e dá a volta no compasso', async () => {
    const s = await loaded()
    analyst.grids[0].ok({ bpm: 120, firstBeat: 0.25 })
    await settle()
    const walk = (d: 1 | -1) => Array.from({ length: 4 }, () => { s.touch((c) => c.moveOne(d)); return [s.click().shift, s.click().grid!.firstBar] })
    expect(walk(1)).toEqual([[1, 0.75], [2, 1.25], [-1, 1.75], [0, 0.25]])
    expect(walk(-1)).toEqual([[-1, 1.75], [2, 1.25], [1, 0.75], [0, 0.25]])
  })

  it('o ajuste fino anda de 10 em 10 ms e para em 500 pros dois lados', async () => {
    const s = await loaded()
    s.touch((c) => c.nudge(10))
    expect(s.click().offsetMs).toBe(10)
    for (let i = 0; i < 60; i++) s.touch((c) => c.nudge(10))
    expect(s.click().offsetMs).toBe(500)
    for (let i = 0; i < 110; i++) s.touch((c) => c.nudge(-10))
    expect(s.click().offsetMs).toBe(-500)
  })
})

describe('gerar', () => {
  it('cria o canal alinhado na bateria, com tudo o que está na tela, e não se refaz sozinho', async () => {
    measuresFine()
    const s = await loaded()
    s.touch((c) => c.setAccent(false))
    s.touch((c) => c.setMeter('6/8'))
    s.touch((c) => c.moveOne(-1))
    s.touch((c) => c.nudge(-10))
    s.touch((c) => c.setSel({ type: 'Cowbell' }))
    await settle(1000)
    expect(s.click().hasClick).toBe(false)
    const end = s.start('generate')
    expect(s.click().busy).toBe('click')
    await settle()
    expect(end()).toBe(true)
    expect(made.map((m) => m.input)).toEqual([{
      plan: { bpm: 98, firstBeat: expect.closeTo(0.24, 6), downbeat: -1 }, durationSec: 20, sel: { type: 'Cowbell', subdivision: 'quarter' }, accentBeat1: false, meter: '6/8',
    }])
    expect(s.click()).toMatchObject({ hasClick: true, busy: null, message: null })
    await settle(10_000)
    expect(made).toHaveLength(1)
  })

  it('pulso pouco claro: o click sai no BPM da tela, do começo da música, com o ajuste da pessoa', async () => {
    analyst.answer = () => ({ bpm: 87.3, firstBeat: 0.4, downbeat: 2, confidence: 0.05 })
    const s = await loaded()
    s.touch((c) => c.nudge(10))
    s.start('generate')
    await settle()
    expect(made[0].input.plan).toEqual({ bpm: 98, firstBeat: 0.01, downbeat: 0 })
  })

  it('sem BPM e com o pulso pouco claro não há em que alinhar: o click não sai em 120, e a frase pede o BPM', async () => {
    analyst.answer = () => ({ bpm: 87.3, confidence: 0.05 })
    const s = await loaded(noBpm())
    const end = s.start('generate')
    await settle()
    expect(end()).toBe(false)
    expect(made).toHaveLength(0)
    expect(s.click()).toMatchObject({ hasClick: false, busy: null, message: 'Diga o BPM antes de criar o click: detecte, bata o tempo ou digite o número.' })
    // Com o BPM que a pessoa pôs, sai.
    s.touch((c) => c.setBpm('90'))
    await settle(1000)
    s.start('generate')
    await settle()
    expect(made[0].input.plan).toMatchObject({ bpm: 90 })
    expect(s.click().message).toBeNull()
  })

  it('com a bateria ainda descendo, espera ela: o click nasce alinhado e do tamanho da música', async () => {
    measuresFine()
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    const s = await loaded()
    const end = s.start('generate')
    await settle(5000)
    expect(made).toHaveLength(0)
    expect(s.click().busy).toBe('click')
    drums.open()
    await settle()
    expect(end()).toBe(true)
    expect(made[0].input).toMatchObject({ plan: { bpm: 98, firstBeat: 0.25 }, durationSec: 20 })
  })

  it('a bateria que não carrega não impede o click: ele sai no BPM digitado, do começo', async () => {
    device.broken.add(stemUrl('drums'))
    const s = await loaded()
    s.start('generate')
    await settle()
    expect(made[0].input.plan).toEqual({ bpm: 98, firstBeat: 0, downbeat: 0 })
    expect(s.click().hasClick).toBe(true)
  })

  it('a bateria falhou e as outras ainda descem: espera saber o tamanho da música', async () => {
    const bass = gate()
    device.broken.add(stemUrl('drums'))
    device.held.set(stemUrl('bass'), bass)
    const s = await loaded()
    s.start('generate')
    await settle(5000)
    expect(made).toHaveLength(0)
    bass.open()
    await settle()
    expect(made[0].input).toMatchObject({ plan: { bpm: 98, firstBeat: 0 }, durationSec: 20 })
  })

  it('a bateria que falhou e está sendo baixada de novo também é esperada', async () => {
    measuresFine()
    device.broken.add(stemUrl('drums'))
    const s = await loaded()
    const drums = gate()
    device.broken.clear()
    device.held.set(stemUrl('drums'), drums)
    act(() => s.tracks().engine.retry('drums'))
    s.start('generate')
    await settle(5000)
    expect(made).toHaveLength(0)
    drums.open()
    await settle()
    expect(made[0].input.plan).toMatchObject({ bpm: 98, firstBeat: 0.25 })
  })

  it('nenhuma faixa carregou: o click sai mesmo assim', async () => {
    for (const id of ['vocals', 'drums', 'bass']) device.broken.add(stemUrl(id))
    const s = await loaded()
    s.start('generate')
    await settle()
    expect(made[0].input).toMatchObject({ plan: { bpm: 98, firstBeat: 0 }, durationSec: 600 })
  })

  it('enquanto a música está sendo medida, espera essa mesma medida: o click sai no BPM dela, não em 120', async () => {
    const s = await loaded(noBpm())
    s.start('generate')
    await settle()
    expect(analyst.grids).toHaveLength(1)
    expect(made).toHaveLength(0)
    analyst.grids[0].ok()
    await settle()
    expect(made[0].input.plan.bpm).toBe(98.4)
    expect(s.click().bpm).toBe('98.4')
  })

  it('não deu: mostra a frase, e gerar de novo limpa ela', async () => {
    measuresFine()
    instant = false
    const s = await loaded()
    const end = s.start('generate')
    await settle()
    made[0].fail()
    await settle()
    expect(end()).toBe(false)
    expect(s.click()).toMatchObject({ busy: null, hasClick: false, message: BPM_COPY.clickError })
    instant = true
    s.start('generate')
    await settle()
    expect(s.click()).toMatchObject({ hasClick: true, message: null })
  })
})

describe('refazer o click', () => {
  const tapTwice = async (s: ReturnType<typeof open>) => { s.touch((c) => c.tap()); await settle(500); s.touch((c) => c.tap()) }
  type Act = (s: ReturnType<typeof open>) => void | Promise<void>
  const CONTROLS: [string, Act, object][] = [
    ['o BPM digitado', (s) => s.touch((c) => c.setBpm('110')), { plan: { bpm: 110 } }],
    ['mais', (s) => s.touch((c) => c.step(1)), { plan: { bpm: 99 } }],
    ['menos', (s) => s.touch((c) => c.step(-1)), { plan: { bpm: 97 } }],
    ['o Tap', tapTwice, { plan: { bpm: 120 } }],
    ['2x', (s) => s.touch((c) => c.scale(2)), { plan: { bpm: 196 } }],
    ['metade', (s) => s.touch((c) => c.scale(0.5)), { plan: { bpm: 49 } }],
    ['a detecção', (s) => act(() => s.click().detect()), { plan: { bpm: 98.4 } }],
    ['o compasso', (s) => s.touch((c) => c.setMeter('3/4')), { meter: '3/4' }],
    ['o acento', (s) => s.touch((c) => c.setAccent(false)), { accentBeat1: false }],
    ['o 1', (s) => s.touch((c) => c.moveOne(1)), { plan: { downbeat: 1 } }],
    ['o ajuste fino', (s) => s.touch((c) => c.nudge(10)), { plan: { firstBeat: 0.26 } }],
    ['o som', (s) => s.touch((c) => c.setSel({ type: 'Blip' })), { sel: { type: 'Blip' } }],
    ['a subdivisão', (s) => s.touch((c) => c.setSel({ subdivision: 'eighth' })), { sel: { subdivision: 'eighth' } }],
  ]

  it.each(CONTROLS)('%s: 600 ms depois, uma vez só, do jeito novo', async (_, change, expected) => {
    measuresFine()
    const s = await loaded(withClick())
    await change(s)
    await settle(599)
    expect(made).toHaveLength(0)
    await settle(1)
    await settle(10_000)
    expect(made).toHaveLength(1)
    expect(made[0].input).toMatchObject(expected)
    expect(s.tracks().stems.find((x) => x.id === CLICK_ID)!.url).toMatch(/^blob:/)
  })

  it.each(CONTROLS)('%s sem click na separação: nada é gerado', async (_, change) => {
    measuresFine()
    const s = await loaded()
    await change(s)
    await settle(10_000)
    expect(made).toHaveLength(0)
    expect(s.click().hasClick).toBe(false)
  })

  it('várias mudanças seguidas viram um click só, com a última valendo e uma medida só', async () => {
    measuresFine()
    const s = await loaded(withClick())
    const before = analyst.grids.length
    for (const bpm of ['100', '104', '108']) { s.touch((c) => c.setBpm(bpm)); await settle(300) }
    s.touch((c) => c.setMeter('3/4'))
    await settle(10_000)
    expect(made.map((m) => [m.input.plan.bpm, m.input.meter])).toEqual([[108, '3/4']])
    // A régua e o click pedem a mesma conta: ela é feita uma vez.
    expect(analyst.grids.slice(before)).toMatchObject([{ near: 108, beats: 3 }])
  })

  it('abrir uma separação que já tem click não gera nada', async () => {
    measuresFine()
    const s = await loaded(withClick())
    await settle(10_000)
    expect(s.click()).toMatchObject({ hasClick: true, bpm: '98' })
    expect(made).toHaveLength(0)
  })

  it('o click mais novo vale, mesmo que o de antes fique pronto depois', async () => {
    measuresFine()
    instant = false
    const s = await loaded(withClick())
    s.touch((c) => c.setBpm('100'))
    await settle(1000)
    s.touch((c) => c.setBpm('110'))
    await settle(1000)
    expect(made.map((m) => m.input.plan.bpm)).toEqual([100, 110])
    made[1].done()
    await settle()
    const { key } = s.tracks().stems.find((x) => x.id === CLICK_ID)!
    expect(s.click().busy).toBeNull()
    made[0].done()
    await settle()
    expect(s.tracks().stems.find((x) => x.id === CLICK_ID)!.key).toBe(key)
    expect(cloud.uploads).toHaveLength(1)
  })

  it('mudar enquanto o primeiro click ainda está sendo feito: ele sai do jeito novo', async () => {
    measuresFine()
    instant = false
    const s = await loaded()
    s.start('generate')
    await settle()
    s.touch((c) => c.setBpm('110'))
    await settle(1000)
    for (const m of made) m.done()
    await settle()
    expect(made.at(-1)!.input.plan.bpm).toBe(110)
    expect(s.click().hasClick).toBe(true)
    expect(cloud.uploads).toHaveLength(1)
  })

  it('a tela fechou no meio: o click não entra em lugar nenhum', async () => {
    measuresFine()
    instant = false
    const s = await loaded(withClick())
    s.touch((c) => c.setBpm('100'))
    await settle(1000)
    s.close()
    made[0].done()
    await settle(60_000)
    expect(cloud.uploads).toHaveLength(0)
    expect(device.local.size).toBe(0)
  })

  it('fechar no meio da medida: o click nem começa a ser feito', async () => {
    const s = await loaded()
    const end = s.start('generate')
    await settle()
    s.close()
    analyst.grids[0].no()
    await settle()
    expect(end()).toBe(false)
    expect(made).toHaveLength(0)
  })

  it('fechar antes dos 600 ms: nada é gerado depois', async () => {
    measuresFine()
    const s = await loaded(withClick())
    s.touch((c) => c.setBpm('100'))
    s.close()
    await settle(10_000)
    expect(made).toHaveLength(0)
  })
})

describe('detectar pelo botão', () => {
  it('mede do zero, mostra o BPM e a frase, e devolve o 1 pro lugar', async () => {
    const s = await loaded()
    analyst.grids[0].ok()
    await settle()
    s.touch((c) => c.moveOne(1))
    const end = s.start('detect')
    expect(s.click()).toMatchObject({ busy: 'bpm', info: '' })
    expect(analyst.grids[1]).toMatchObject({ near: undefined, beats: 4 })
    analyst.grids[1].ok({ bpm: 101.2 })
    await settle()
    expect(end()).toBe('fim')
    expect(s.click()).toMatchObject({ busy: null, bpm: '101.2', bpmKnown: true, shift: 0, info: '101.20 BPM medido na faixa Bateria.', grid: { bpm: 101.2 } })
  })

  it('pulso pouco claro sem BPM: a frase manda bater o tempo, e a régua só conta compassos quando a pessoa diz o BPM', async () => {
    analyst.answer = () => ({ bpm: 87.3, confidence: 0.05 })
    const s = await loaded(noBpm())
    await act(() => s.click().detect())
    expect(s.click()).toMatchObject({ bpm: '120', bpmKnown: false, grid: null, busy: null, info: 'Pulso pouco claro nessa música (Bateria). Confira o BPM em "Bater o tempo".' })
    await settle(10_000)
    expect(s.click()).toMatchObject({ bpmKnown: false, grid: null })
    s.touch((c) => c.setBpm('87'))
    await settle(10_000)
    expect(s.click()).toMatchObject({ bpm: '87', bpmKnown: true, grid: { bpm: 87, firstBar: 0 } })
  })

  it('pulso pouco claro com o BPM já certo: só a frase aparece; o BPM, o 1, a régua e o click ficam como estavam', async () => {
    const s = await loaded(withClick())
    analyst.grids[0].ok()
    await settle()
    s.touch((c) => c.moveOne(1))
    await settle(1000)
    const before = s.click()
    made.length = 0
    s.start('detect')
    analyst.grids.at(-1)!.ok({ bpm: 87.3, confidence: 0.05 })
    await settle(10_000)
    expect(s.click().info).toMatch(/^Pulso pouco claro/)
    expect(s.click()).toMatchObject({ bpm: '98', bpmKnown: true, shift: 1, grid: before.grid })
    expect(made).toHaveLength(0)
  })

  it('antes de a faixa chegar, sem faixa pra medir e com a conta quebrada: a frase de cada um, e o BPM fica', async () => {
    const drums = gate()
    device.held.set(stemUrl('drums'), drums)
    const s = await loaded()
    await act(() => s.click().detect())
    expect(s.click()).toMatchObject({ info: 'Espere a faixa Bateria carregar pra medir o BPM.', busy: null, bpm: '98' })
    expect(analyst.grids).toHaveLength(0)
    const onlyVoice = await loaded(separation(['vocals']))
    await act(() => onlyVoice.click().detect())
    expect(onlyVoice.click().info).toBe(BPM_COPY.noTrack)
    drums.open()
    await settle()
    s.start('detect')
    analyst.grids.at(-1)!.no()
    await settle()
    expect(s.click()).toMatchObject({ info: BPM_COPY.detectError, busy: null, bpm: '98' })
  })
})

describe('o que fica no aparelho', () => {
  it('compasso, mover o 1 e ajuste fino voltam ao reabrir aquela separação, e só nela', async () => {
    measuresFine()
    const s = await loaded()
    s.touch((c) => c.setMeter('6/8'))
    s.touch((c) => c.moveOne(1))
    s.touch((c) => c.moveOne(1))
    s.touch((c) => c.nudge(-10))
    s.close()
    const again = open()
    expect(again.click()).toMatchObject({ meter: '6/8', shift: 2, offsetMs: -10 })
    await settle()
    expect(analyst.grids.at(-1)).toMatchObject({ beats: 6 })
    expect(open(separation(undefined, { id: 'sep_2' })).click()).toMatchObject({ meter: '4/4', shift: 0, offsetMs: 0 })
  })

  it('o som escolhido vale pra próxima separação', async () => {
    const s = await loaded()
    s.touch((c) => c.setSel({ type: 'Woodblock', subdivision: 'eighth' }))
    s.close()
    expect(open(separation(undefined, { id: 'sep_2' })).click().sel).toEqual({ type: 'Woodblock', subdivision: 'eighth' })
  })
})

describe('a prévia do som', () => {
  /** O que toca fora do motor da separação. */
  const previews = () => device.contexts.slice(1).flatMap((c) => nodesOf(c, 'AudioBufferSourceNode')).filter((n) => n.starts.length > 0)

  it('sem click, mudar o som toca a amostra dele e fecha o áudio depois', async () => {
    const s = await loaded()
    s.touch((c) => c.setSel({ type: 'Blip' }))
    await settle()
    expect(device.fetched.at(-1)).toBe(getClickSampleUrl('Blip', 'quarter'))
    expect(previews()).toHaveLength(1)
    await settle(5000)
    expect(device.openContexts()).toEqual([device.contexts[0]])
  })

  it('com click: parado toca a prévia; tocando não, o som novo se ouve na música', async () => {
    measuresFine()
    const s = await loaded(withClick())
    s.touch((c) => c.setSel({ type: 'Blip' }))
    await settle(5000)
    expect(previews()).toHaveLength(1)
    await act(async () => { await s.tracks().engine.play() })
    s.touch((c) => c.setSel({ type: 'Classic' }))
    await settle(5000)
    expect(previews()).toHaveLength(1)
  })

  it('sem internet, a prévia que não chega não deixa áudio aberto', async () => {
    const s = await loaded()
    device.offline = true
    s.touch((c) => c.setSel({ type: 'Blip' }))
    await settle(5000)
    expect(previews()).toHaveLength(0)
    expect(device.openContexts()).toEqual([device.contexts[0]])
  })

  it('no iPhone o áudio da prévia acorda dentro do toque, antes de esperar a amostra', async () => {
    const s = await loaded()
    const resume = vi.spyOn(device.contexts[0].constructor.prototype as { resume(): Promise<void> }, 'resume')
    s.touch((c) => { c.setSel({ type: 'Blip' }); expect(resume).toHaveBeenCalledTimes(1) })
    await settle()
  })

  it('som sem a subdivisão marcada (o Saw no 1/16) vai pra mais próxima que existe', async () => {
    const s = await loaded()
    s.touch((c) => c.setSel({ subdivision: 'sixteenth' }))
    s.touch((c) => c.setSel({ type: 'Saw' }))
    const { type, subdivision } = s.click().sel
    expect([type, subdivision]).toEqual(['Saw', 'eighth'])
    expect(isClickAvailable(type, subdivision)).toBe(true)
  })
})
