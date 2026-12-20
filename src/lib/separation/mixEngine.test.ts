// O motor da tela da Separação (plano de 2026-12-20, passo 3) num AudioContext de mentira: todas as
// faixas no mesmo instante, ciclo do próprio nó, nada do que se mexe tocando para a música, faixa que
// chega no meio alinhada, o tempo ouvido e soltar tudo.
import { describe, expect, it, vi } from 'vitest'
import { asAudioContext, asFake, FakeAudioBuffer, FakeAudioContext, nodesOf, valueAt, type FakeAudioBufferSourceNode } from '../../test/fakeAudio'
import { MixEngine, positionOf, silenced, type EngineTrack, type MixState } from './mixEngine'

const SR = 48000
const SONG = 20
const flush = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)) }
const mix = (over: Partial<MixState> = {}): MixState => ({ volume: 1, pan: 0, muted: false, soloed: false, ...over })
const track = (id: string, over: Partial<EngineTrack> = {}): EngineTrack => ({ id, key: id, url: `https://r2/${id}`, ...over })

/** Cada endereço decodifica num tamanho (segundos); `preso` segura a resposta até soltar. */
function setup(over: { seconds?: Record<string, number>; state?: AudioContextState; outputLatency?: number; falha?: Set<string>; preso?: Map<string, Promise<void>> } = {}) {
  const sizes: string[] = []
  const ctx = new FakeAudioContext({
    sampleRate: SR, outputLatency: over.outputLatency ?? 0,
    decode: async (data) => {
      const id = sizes[data.byteLength]
      return new FakeAudioBuffer(1, Math.round((over.seconds?.[id] ?? SONG) * SR), SR)
    },
  })
  if (over.state) (ctx as unknown as { state: AudioContextState }).state = over.state
  const fetchImpl = vi.fn(async (url: string) => {
    const id = url.split('/').pop()!
    await over.preso?.get(id)
    if (over.falha?.has(id)) return new Response('x', { status: 500 })
    sizes.push(id)
    return new Response(new Uint8Array(sizes.length - 1))
  }) as unknown as typeof fetch
  const ended = vi.fn()
  const engine = new MixEngine({ createContext: () => asAudioContext(ctx), fetchImpl, memory: null, onEnded: ended })
  const sources = () => nodesOf(ctx, 'AudioBufferSourceNode')
  const live = () => sources().filter((n) => n.starts.length > 0 && n.stops.length === 0)
  return { ctx, engine, sources, live, ended, fetchImpl }
}

async function loaded(ids: string[], over: Parameters<typeof setup>[0] = {}) {
  const s = setup(over)
  s.engine.setTracks(ids.map((id) => track(id, { generated: id === 'click' || id === 'guia' })))
  await flush(ids.length * 8)
  return s
}
const start = (n: FakeAudioBufferSourceNode) => n.starts[0]

describe('positionOf: a conta da posição', () => {
  it('anda com o relógio e dá a volta no ciclo', () => {
    const a = { when: 10, position: 4, cycle: null }
    expect(positionOf(a, 9)).toBe(4)
    expect(positionOf(a, 12.5)).toBe(6.5)
    const c = { when: 10, position: 4, cycle: { start: 2, end: 6 } }
    expect(positionOf(c, 11.5)).toBe(5.5)
    expect(positionOf(c, 12.5)).toBe(2.5)
    expect(positionOf(c, 12.5 + 40)).toBeCloseTo(2.5, 6)
  })
})

describe('silenced', () => {
  it('calada pelo mudo dela ou pelo solo de outra', () => {
    const all = { a: mix({ soloed: true }), b: mix(), c: mix({ muted: true, soloed: true }) }
    expect(['a', 'b', 'c'].map((id) => silenced(id, all))).toEqual([false, true, true])
    expect(silenced('b', { b: mix() })).toBe(false)
  })
})

describe('tocar', () => {
  it('todas as faixas começam no mesmo instante, no mesmo ponto e numa amostra cheia', async () => {
    const t = await loaded(['drums', 'bass', 'vocals'])
    t.ctx.currentTime = 3.00001
    t.engine.seek(5)
    await t.engine.play()
    expect(t.live()).toHaveLength(3)
    const whens = new Set(t.live().map((n) => start(n).when))
    expect(whens.size).toBe(1)
    const [when] = whens
    expect(when).toBeGreaterThan(3)
    expect(Math.abs(when * SR - Math.round(when * SR))).toBeLessThan(1e-6)
    expect(t.live().map((n) => start(n).offset)).toEqual([5, 5, 5])
    expect(t.engine.getSnapshot().playing).toBe(true)
  })

  it('no iPhone espera o áudio acordar antes de agendar', async () => {
    const t = await loaded(['drums'], { state: 'suspended' })
    let acordar!: () => void
    t.ctx.resume = () => new Promise<void>((r) => { acordar = () => { (t.ctx as unknown as { state: string }).state = 'running'; r() } })
    const p = t.engine.play()
    await flush(3)
    expect(t.live()).toHaveLength(0)
    t.ctx.currentTime = 2
    acordar()
    await p
    expect(start(t.live()[0]).when).toBeGreaterThan(2)
  })

  it('o modo de áudio do iPhone e do iPad só muda quando a pessoa toca aqui: abrir com a VS tocando não mexe no som dela', async () => {
    const session = { type: 'auto' }
    vi.stubGlobal('navigator', { audioSession: session })
    try {
      const { engine } = await loaded(['bateria'])
      expect(engine.bufferOf('bateria')).not.toBeNull()
      expect(session.type).toBe('auto')
      await engine.play()
      expect(session.type).toBe('playback')
    } finally { vi.unstubAllGlobals() }
  })

  it('pausar enquanto o áudio acorda não deixa a música começar depois', async () => {
    const t = await loaded(['drums'], { state: 'suspended' })
    let acordar!: () => void
    t.ctx.resume = () => new Promise<void>((r) => { acordar = r })
    const p = t.engine.play()
    t.engine.pause()
    acordar()
    await p
    expect(t.live()).toHaveLength(0)
    expect(t.engine.getSnapshot().playing).toBe(false)
  })

  it('pausa e volta de onde parou, pelo tempo que se ouvia (desconta o atraso da saída)', async () => {
    const t = await loaded(['drums'], { outputLatency: 0.2 })
    await t.engine.play()
    const { when } = start(t.live()[0])
    t.ctx.currentTime = when + 3
    expect(t.engine.now()).toBeCloseTo(2.8, 6)
    t.engine.pause()
    expect(t.live()).toHaveLength(0)
    expect(t.engine.now()).toBeCloseTo(2.8, 6)
    await t.engine.play()
    expect(start(t.live()[0]).offset).toBeCloseTo(2.8, 3)
  })

  it('buscar tocando leva todas juntas pro ponto novo', async () => {
    const t = await loaded(['drums', 'bass'])
    await t.engine.play()
    t.ctx.currentTime = 2
    t.engine.seek(12)
    expect(t.live()).toHaveLength(2)
    expect(t.live().map((n) => start(n).offset)).toEqual([12, 12])
    expect(new Set(t.live().map((n) => start(n).when)).size).toBe(1)
    expect(t.engine.now()).toBe(12)
  })

  it('no fim da música para tudo, volta pro começo e avisa uma vez', async () => {
    const t = await loaded(['drums', 'bass'])
    await t.engine.play()
    t.ctx.currentTime = start(t.live()[0]).when + SONG + 0.1
    t.engine.checkEnd()
    t.engine.checkEnd()
    expect(t.engine.getSnapshot().playing).toBe(false)
    expect(t.engine.now()).toBe(0)
    expect(t.live()).toHaveLength(0)
    expect(t.ended).toHaveBeenCalledTimes(1)
    // Com a tela parada (aba escondida) quem avisa é o próprio nó.
    await t.engine.play()
    t.ctx.currentTime += SONG + 1
    for (const n of t.live()) n.dispatchEvent(new Event('ended'))
    expect(t.engine.getSnapshot().playing).toBe(false)
    expect(t.ended).toHaveBeenCalledTimes(2)
  })

  it('tocar no finzinho recomeça do zero', async () => {
    const t = await loaded(['drums'])
    t.engine.seek(SONG)
    await t.engine.play()
    expect(start(t.live()[0]).offset).toBe(0)
  })
})

describe('mexer tocando não para a música', () => {
  it('volume, pan, mudo, solo e o geral só mexem nos parâmetros', async () => {
    const t = await loaded(['drums', 'bass'])
    await t.engine.play()
    const antes = t.sources().length
    t.engine.setMix({ drums: mix({ volume: 0.5, pan: -0.4 }), bass: mix({ muted: true }) }, 0.7)
    t.ctx.currentTime += 1
    expect(t.sources()).toHaveLength(antes)
    expect(t.live()).toHaveLength(2)
    const level = (id: string) => valueAt(asFake(t.engine.nodesFor(id)!.gain.gain), t.ctx.currentTime)
    expect(level('drums')).toBeCloseTo(0.5, 3)
    expect(level('bass')).toBeCloseTo(0, 3)
    expect(valueAt(asFake(t.engine.nodesFor('drums')!.pan.pan), t.ctx.currentTime)).toBeCloseTo(-0.4, 3)
    t.engine.setMix({ drums: mix(), bass: mix({ soloed: true }) }, 1)
    t.ctx.currentTime += 1
    expect(level('drums')).toBeCloseTo(0, 3)
    expect(level('bass')).toBeCloseTo(1, 3)
  })

  it('ligar o ciclo com a agulha dentro dele não dá salto: as de antes param na amostra em que as novas entram', async () => {
    const t = await loaded(['drums', 'bass'])
    await t.engine.play()
    const velhos = t.live()
    const w0 = start(velhos[0]).when
    t.ctx.currentTime = w0 + 5
    t.engine.setCycle({ start: 4, end: 8 })
    const novos = t.live()
    expect(novos).toHaveLength(2)
    const { when, offset } = start(novos[0])
    expect(offset).toBeCloseTo(when - w0, 5)
    for (const v of velhos) expect(v.stops).toEqual([when])
    for (const n of novos) expect([n.loop, n.loopStart, n.loopEnd]).toEqual([true, 4, 8])
    t.ctx.currentTime = when + 4
    expect(t.engine.now()).toBeGreaterThanOrEqual(4)
    expect(t.engine.now()).toBeLessThan(8)
  })

  it('agulha fora do ciclo: vai pro começo dele', async () => {
    const t = await loaded(['drums'])
    await t.engine.play()
    t.ctx.currentTime = 3
    t.engine.setCycle({ start: 10, end: 14 })
    expect(start(t.live()[0]).offset).toBe(10)
    expect(t.engine.now()).toBe(10)
    // Desligar segue em frente, sem salto.
    t.ctx.currentTime += 1
    t.engine.setCycle(null)
    const n = t.live()[0]
    expect(n.loop).toBe(false)
    expect(start(n).offset).toBeGreaterThan(10)
  })

  it('tocar com o ciclo ligado e a agulha fora começa no ciclo', async () => {
    const t = await loaded(['drums'])
    t.engine.setCycle({ start: 10, end: 14 })
    t.engine.seek(2)
    await t.engine.play()
    expect(start(t.live()[0]).offset).toBe(10)
  })

  it('a faixa que fica pronta no meio entra alinhada, sem mexer nas outras', async () => {
    let soltar!: () => void
    const t = setup({ preso: new Map([['vocals', new Promise<void>((r) => { soltar = r })]]) })
    t.engine.setTracks([track('drums'), track('vocals')])
    await flush()
    await t.engine.play()
    expect(t.live()).toHaveLength(1)
    const drums = t.live()[0]
    t.ctx.currentTime = start(drums).when + 6
    soltar()
    await flush(15)
    expect(t.live()).toHaveLength(2)
    const nova = t.live()[1]
    // Onde a música vai estar no instante em que ela entra.
    expect(start(nova).offset).toBeCloseTo(start(nova).when - start(drums).when, 5)
    expect(drums.stops).toEqual([])
  })

  it('click novo: o velho toca até o novo estar pronto e os dois trocam na mesma amostra', async () => {
    const t = await loaded(['drums', 'click'])
    await t.engine.play()
    const [drums, velho] = t.live()
    t.ctx.currentTime = 4
    t.engine.setTracks([track('drums'), track('click', { key: 'click2', url: 'https://r2/click2', generated: true })])
    expect(velho.stops).toEqual([])
    await flush(15)
    expect(drums.stops).toEqual([])
    const novo = t.live().find((n) => n !== drums)!
    expect(velho.stops).toEqual([start(novo).when])
    expect(start(novo).offset).toBeCloseTo(start(novo).when - start(drums).when, 5)
  })

  it('na troca do click, o áudio da faixa é sempre o dela: nulo até o novo chegar, com o velho ainda tocando', async () => {
    const t = await loaded(['drums', 'click'])
    await t.engine.play()
    const velho = t.engine.bufferOf('click')
    t.engine.setTracks([track('drums'), track('click', { key: 'novo', url: 'https://r2/click', generated: true })])
    expect(t.engine.bufferOf('click')).toBeNull()
    expect(t.live()).toHaveLength(2)
    await flush(15)
    expect(t.engine.bufferOf('click')).not.toBeNull()
    expect(t.engine.bufferOf('click')).not.toBe(velho)
  })

  it('o mesmo áudio em outro endereço (subiu pra nuvem) não baixa de novo', async () => {
    const t = await loaded(['drums', 'click'])
    const pedidos = vi.mocked(t.fetchImpl).mock.calls.length
    t.engine.setTracks([track('drums'), track('click', { url: 'https://nuvem/click', generated: true })])
    await flush()
    expect(t.fetchImpl).toHaveBeenCalledTimes(pedidos)
  })

  it('tirar uma faixa cala só ela', async () => {
    const t = await loaded(['drums', 'click'])
    await t.engine.play()
    const [drums, click] = t.live()
    t.engine.setTracks([track('drums')])
    expect(drums.stops).toEqual([])
    expect(click.stops).toHaveLength(1)
    expect(t.engine.getSnapshot().status.click).toBeUndefined()
  })
})

describe('ciclo na mesma amostra em todas', () => {
  it('faixas que terminam com milésimos de diferença voltam juntas', async () => {
    const t = await loaded(['drums', 'bass', 'vocals'], { seconds: { drums: 20, bass: 19.98, vocals: 20.01 } })
    expect(t.engine.getSnapshot().duration).toBeCloseTo(20.01, 5)
    t.engine.setCycle({ start: 0, end: t.engine.getSnapshot().duration })
    await t.engine.play()
    const ends = new Set(t.live().map((n) => n.loopEnd))
    expect(ends.size).toBe(1)
    expect([...ends][0]).toBeCloseTo(19.98, 5)
    // E a posição da tela dá a volta no mesmo ponto que o som.
    t.ctx.currentTime = start(t.live()[0]).when + 19.98 + 1
    expect(t.engine.now()).toBeCloseTo(1, 3)
  })

  it('as pontas do ciclo caem numa amostra cheia', async () => {
    const t = await loaded(['drums'])
    t.engine.setCycle({ start: 1.00000777, end: 5.1234567 })
    await t.engine.play()
    const n = t.live()[0]
    for (const v of [n.loopStart, n.loopEnd]) expect(Math.abs(v * SR - Math.round(v * SR))).toBeLessThan(1e-6)
  })

  it('faixa bem mais curta que o ciclo (voz guia antiga) ganha silêncio no fim em vez de dar a volta antes', async () => {
    const t = await loaded(['drums', 'guia'], { seconds: { guia: 6 } })
    t.engine.setCycle({ start: 4, end: 12 })
    await t.engine.play()
    const guia = t.live()[1]
    expect(guia.loopEnd).toBe(12)
    expect(guia.buffer!.duration).toBeGreaterThanOrEqual(12)
  })

  it('a duração é a da música: um click gerado comprido demais não estica', async () => {
    const t = await loaded(['drums', 'click'], { seconds: { click: 600 } })
    expect(t.engine.getSnapshot().duration).toBe(SONG)
  })
})

describe('carregando', () => {
  it('tocar antes de qualquer faixa chegar espera e começa sozinho; pausar desiste', async () => {
    let soltar!: () => void
    const t = setup({ preso: new Map([['drums', new Promise<void>((r) => { soltar = r })]]) })
    t.engine.setTracks([track('drums')])
    await t.engine.play()
    expect(t.engine.getSnapshot()).toMatchObject({ playing: false, waiting: true })
    soltar()
    await flush(15)
    expect(t.engine.getSnapshot()).toMatchObject({ playing: true, waiting: false })
    expect(t.live()).toHaveLength(1)

    const u = setup({ preso: new Map([['drums', new Promise<void>((r) => { soltar = r })]]) })
    u.engine.setTracks([track('drums')])
    await u.engine.play()
    u.engine.pause()
    soltar()
    await flush(15)
    expect(u.engine.getSnapshot()).toMatchObject({ playing: false, waiting: false })
  })

  it('a faixa que falha mostra o estado dela, as outras tocam, e tentar de novo põe ela pra dentro', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const falha = new Set(['bass'])
    const t = await loaded(['drums', 'bass', 'vocals'], { falha })
    expect(t.engine.getSnapshot().status).toEqual({ drums: 'pronta', bass: 'falhou', vocals: 'pronta' })
    await t.engine.play()
    expect(t.live()).toHaveLength(2)
    falha.clear()
    t.engine.retry('bass')
    await flush(15)
    expect(t.engine.getSnapshot().status.bass).toBe('pronta')
    expect(t.live()).toHaveLength(3)
    err.mockRestore()
  })

  it('avisa quem escuta só quando algo muda, sempre com um retrato novo', async () => {
    const t = setup()
    const ouvidos: unknown[] = []
    const sair = t.engine.subscribe(() => ouvidos.push(t.engine.getSnapshot()))
    const antes = t.engine.getSnapshot()
    t.engine.setTracks([track('drums')])
    await flush()
    expect(ouvidos.length).toBeGreaterThan(1)
    expect(t.engine.getSnapshot()).not.toBe(antes)
    expect(t.engine.getSnapshot()).toBe(t.engine.getSnapshot())
    sair()
    const n = ouvidos.length
    await t.engine.play()
    expect(ouvidos).toHaveLength(n)
  })
})

describe('memória', () => {
  it('unload solta o áudio e guarda as faixas; reload traz de volta no mesmo ponto', async () => {
    const t = await loaded(['drums', 'bass'])
    t.engine.seek(7)
    await t.engine.play()
    t.engine.unload()
    expect(t.live()).toHaveLength(0)
    expect(t.engine.bufferOf('drums')).toBeNull()
    expect(t.engine.getSnapshot()).toMatchObject({ playing: false, duration: SONG })
    t.engine.reload()
    await flush(20)
    expect(t.engine.bufferOf('drums')).not.toBeNull()
    expect(t.engine.now()).toBeCloseTo(7, 1)
  })

  it('release para o som, cancela o que está descendo e fecha o contexto', async () => {
    const t = await loaded(['drums'])
    await t.engine.play()
    // Quem ainda esperava uma faixa fica sabendo que ela não vem mais.
    const avisos: unknown[] = []
    t.engine.subscribe(() => avisos.push(t.engine.getSnapshot().status))
    t.engine.release()
    expect(avisos).toEqual([{}])
    await flush()
    expect(t.live()).toHaveLength(0)
    expect(t.ctx.state).toBe('closed')
    expect(t.engine.bufferOf('drums')).toBeNull()
    await t.engine.play()
    expect(t.live()).toHaveLength(0)
  })

  it('sem tocar nem carregar, nenhum contexto de áudio é criado', () => {
    const createContext = vi.fn()
    const e = new MixEngine({ createContext, memory: null })
    e.setMix({}, 1)
    e.release()
    expect(createContext).not.toHaveBeenCalled()
  })
})

describe('nível', () => {
  it('lê o pico de cada faixa e do geral, de 0 a 1 numa escala de 48 dB', async () => {
    const t = await loaded(['drums'])
    expect(t.engine.level('drums')).toBe(0)
    const meter = asFake(t.engine.nodesFor('drums')!.meter)
    meter.getFloatTimeDomainData = (a: Float32Array) => { a.fill(0); a[3] = -0.5 }
    expect(t.engine.level('drums')).toBeCloseTo((20 * Math.log10(0.5) + 48) / 48, 2)
    expect(t.engine.level('nao-existe')).toBe(0)
    expect(t.engine.masterLevel()).toBe(0)
  })
})
