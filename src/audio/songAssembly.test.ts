// A montagem por família (T3 do plano de 2026-11-29) com o AudioContext falso: a soma de cada grupo
// tem de dar, em cada saída, o mesmo que as faixas separadas dão hoje pelo StereoPannerNode (a lei de
// 1 canal e a de 2), com volume e mute assados e o Solo de fora; Click e Guia sozinhos; a faixa de
// lados iguais com 1 lado; uma faixa por vez; o tom antes de soltar; a duração; os pedaços que cedem
// a vez; e o andamento. O som de verdade no Chrome é o cenário FAMILIA do verify-pitch.
import { describe, expect, it } from 'vitest'
import { asAudioContext, createFakeAudioContext, FakeAudioBuffer, type FakeAudioContext } from '../test/fakeAudio'
import type { Channel } from '../types'
import { GROUPS, groupChannelId, type GroupKey } from '../lib/familyGroups'
import type { PanClass } from '../lib/memoryBudget'
import type { SavedChannel } from '../lib/repertoireSchema'
import { assembleSong, pannerGains, SAME_SIDES_TOLERANCE, type AssembleInput, type ChannelSpec, type TrackSource } from './songAssembly'

const SR = 48000
const SONG = 'song-1'

// Sinal determinístico e diferente por faixa e por lado (sem Math.random: o teste repete igual).
function signal(seed: number, n: number): Float32Array {
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) x[i] = 0.3 * Math.sin(0.013 * (i + 1) * (seed + 1)) + 0.1 * Math.cos(0.0071 * i * (seed + 3))
  return x
}
function buffer(sides: Float32Array[], rate = SR): FakeAudioBuffer {
  const b = new FakeAudioBuffer(sides.length, sides[0].length, rate)
  sides.forEach((x, c) => b.copyToChannel(x, c))
  return b
}

interface TrackDef { id: string; name: string; sides: Float32Array[] | null; mix?: Partial<SavedChannel>; rate?: number; fail?: boolean }
const saved = (t: TrackDef): SavedChannel => ({ id: t.id, name: t.name, volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2', ...t.mix })

// O falso não calcula o som: o conteúdo de cada arquivo é a id da faixa, e o decode devolve o buffer dela.
function setup(defs: TrackDef[], opts: { log?: string[] } = {}) {
  const byId = new Map(defs.map((d) => [d.id, d]))
  let inFlight = 0
  const stats = { maxInFlight: 0, decodes: 0 }
  const ctx: FakeAudioContext = createFakeAudioContext({
    decode: async (data) => {
      const id = new TextDecoder().decode(data)
      inFlight++
      stats.decodes++
      stats.maxInFlight = Math.max(stats.maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 0))
      inFlight--
      const d = byId.get(id)!
      if (d.fail) throw new Error(`arquivo estragado (teste): ${id}`)
      opts.log?.push(`decodificou:${id}`)
      return buffer(d.sides!, d.rate)
    },
  })
  const tracks: TrackSource[] = defs.map((d) => ({
    saved: saved(d),
    read: async () => {
      opts.log?.push(`leu:${d.id}`)
      return d.sides || d.fail ? new TextEncoder().encode(d.id).buffer as ArrayBuffer : null
    },
  }))
  return { ctx, tracks, stats }
}

// Canal sem nós de verdade: a montagem só passa o spec adiante; o motor é que liga (channelFromSpec).
const makeChannel = (spec: ChannelSpec): Channel => ({ ...spec, gainNode: {} as GainNode, pannerNode: {} as StereoPannerNode, sourceNode: null }) as Channel

async function assemble(defs: TrackDef[], over: Partial<AssembleInput> & { log?: string[] } = {}) {
  const { ctx, tracks, stats } = setup(defs, { log: over.log })
  const specs: ChannelSpec[] = []
  const out = await assembleSong({
    songId: SONG, tracks, panClass: 'fixo', ctx: asAudioContext(ctx), shouldGroup: () => true, keepFailed: false,
    makeChannel: (spec) => { specs.push(spec); return makeChannel(spec) },
    ...over,
  })
  return { out, specs, stats, ctx }
}

// ---------- a mistura de hoje, pela lei do StereoPannerNode ----------

/** Saída (E, D) de um canal pelo panner: lei de 1 canal (buffer mono sem upmix) ou de 2 (estéreo, ou mono com upmix). */
function panned(sides: Float32Array[], pan: number, gain: number, upmix = false): [Float64Array, Float64Array] {
  const n = sides[0].length
  const L = new Float64Array(n), R = new Float64Array(n)
  const two = sides.length === 2 || upmix
  const g = pannerGains(two ? 2 : 1, pan)
  const l = sides[0], r = sides.length === 2 ? sides[1] : sides[0]
  for (let i = 0; i < n; i++) {
    const a = l[i], b = two ? r[i] : 0
    L[i] = gain * (g.ll * a + g.rl * b)
    R[i] = gain * (g.lr * a + g.rr * b)
  }
  return [L, R]
}
// O que sai de uma lista de canais, somados (o principal), com o pan efetivo de cada um.
function mixOf(list: { sides: Float32Array[]; pan: number; gain: number; upmix?: boolean }[], n: number): [Float64Array, Float64Array] {
  const L = new Float64Array(n), R = new Float64Array(n)
  for (const ch of list) {
    const [l, r] = panned(ch.sides, ch.pan, ch.gain, ch.upmix)
    for (let i = 0; i < l.length; i++) { L[i] += l[i]; R[i] += r[i] }
  }
  return [L, R]
}
const sidesOf = (b: AudioBuffer) => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c))
const maxDiff = (a: Float64Array, b: Float64Array) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0)

// Uma música com as duas leis: Bateria mono, Percussão estéreo (com volume), Loop mudo, Baixo
// estéreo com pan, Synth Bass de lados iguais (membro, fica estéreo dentro do grupo), Violão sozinho
// de lados iguais, Guitarra sozinha mono, Teclado estéreo e Piano mono com Solo (que não entra).
const N = 2000
const MUSIC: TrackDef[] = [
  { id: 'k', name: 'Click', sides: [signal(1, N)] },
  { id: 'gu', name: 'Guia', sides: [signal(2, N), signal(3, N)], mix: { volume: 0.9 } },
  { id: 'd', name: 'Bateria', sides: [signal(4, N)], mix: { pan: -0.4 } },
  { id: 'pe', name: 'Percussao', sides: [signal(5, N), signal(6, N)], mix: { volume: 0.7, pan: 0.6 } },
  { id: 'lo', name: 'Loop', sides: [signal(7, N)], mix: { muted: true, volume: 1.2 } },
  { id: 'bx', name: 'Baixo', sides: [signal(8, N), signal(9, N)], mix: { volume: 0.8, pan: -0.3 } },
  { id: 'sb', name: 'Synth Bass', sides: [signal(10, N), signal(10, N)], mix: { pan: 0.25 } },
  { id: 'vi', name: 'Violao', sides: [signal(11, N), signal(11, N)], mix: { volume: 0.6, pan: 0.5 } },
  { id: 'gt', name: 'Guitarra', sides: [signal(12, N)], mix: { pan: -1 } },
  { id: 'te', name: 'Teclado', sides: [signal(13, N), signal(14, N)], mix: { pan: 1 } },
  { id: 'pi', name: 'Piano', sides: [signal(15, N)], mix: { soloed: true, volume: 1.1 } },
]
const def = (id: string) => MUSIC.find((d) => d.id === id)!

describe('a soma por grupo é a mistura por faixa de hoje', () => {
  // Pan efetivo de cada faixa como o motor põe (effectivePan): no lado fixo, a VS no lado dela e
  // Click e Guia no do ouvido; no knob, o knob de cada uma.
  const effective = (cls: PanClass, vsSide: number, earSide: number, role: 'click' | 'guide' | 'normal', knob: number) =>
    cls === 'fixo' ? (role === 'normal' ? vsSide : earSide) : (Number.isFinite(knob) ? Math.min(1, Math.max(-1, knob)) : 0)
  const roleOf = (id: string): 'click' | 'guide' | 'normal' => (id === 'k' ? 'click' : id === 'gu' ? 'guide' : 'normal')

  for (const [cls, vsSide, earSide, label] of [['fixo', 1, -1, 'Click e Guia separados'], ['fixo', -1, 1, 'trocado'], ['knob', 0, 0, 'Tudo junto sem pan automático']] as const) {
    it(`${label}: cada saída igual, com volume e mute assados e o Solo de fora`, async () => {
      const { out, specs } = await assemble(MUSIC, { panClass: cls })
      // Hoje: cada faixa no panner dela, com o volume e o mute (o Solo do Piano não conta: ver abaixo).
      const today = mixOf(MUSIC.map((d) => {
        const s = saved(d)
        return { sides: d.sides!, pan: effective(cls, vsSide, earSide, roleOf(d.id), s.pan), gain: s.muted ? 0 : s.volume }
      }), N)
      // Agora: os canais montados, o grupo com o fader em 1 e o pan efetivo dele (Normal).
      const now = mixOf(specs.map((sp) => ({
        sides: sidesOf(sp.buffer), upmix: sp.upmix, gain: sp.muted ? 0 : sp.volume,
        pan: effective(cls, vsSide, earSide, sp.role === 'click' ? 'click' : sp.role === 'guide' ? 'guide' : roleOf(sp.id), sp.pan),
      })), N)
      expect(maxDiff(today[0], now[0])).toBeLessThan(1e-5)
      expect(maxDiff(today[1], now[1])).toBeLessThan(1e-5)
      expect(out.channels.every((c) => !c.soloed || c.id === 'pi')).toBe(true)
    })
  }

  it('grupo de 1 lado no lado fixo e de 2 lados no knob; o grupo nasce com o fader em 1, sem Solo, papel Normal e o nome no plural', async () => {
    for (const cls of ['fixo', 'knob'] as const) {
      const { specs, out } = await assemble(MUSIC, { panClass: cls })
      const groups = specs.filter((s) => s.id.includes(':grupo:'))
      expect(groups.map((g) => g.id)).toEqual(['bateria', 'baixo', 'teclados'].map((k) => groupChannelId(SONG, k as GroupKey)))
      for (const g of groups) {
        expect(g.buffer.numberOfChannels, `${cls} ${g.id}`).toBe(cls === 'fixo' ? 1 : 2)
        expect(g).toMatchObject({ volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2', role: 'normal', upmix: false })
      }
      expect(groups.map((g) => [g.name, g.customName])).toEqual([['Bateria', 'Bateria'], ['Baixo', 'Baixo'], ['Teclados', 'Teclados']])
      expect(out.familyAssembly?.panClass).toBe(cls)
    }
  })

  it('o Solo salvo num membro não vai pro grupo e nem cala as outras famílias; a faixa sozinha guarda o dela', async () => {
    const defs: TrackDef[] = [...MUSIC.filter((d) => d.id !== 'pi'), { ...def('pi'), mix: { soloed: true } }, { id: 'or', name: 'Orgao', sides: [signal(16, N)] }]
    const { specs } = await assemble(defs)
    expect(specs.find((s) => s.id === groupChannelId(SONG, 'teclados'))!.soloed).toBe(false)
    const { specs: s2 } = await assemble([...MUSIC.filter((d) => d.id !== 'gt'), { ...def('gt'), mix: { soloed: true } }])
    expect(s2.find((s) => s.id === 'gt')!.soloed).toBe(true)
  })
})

describe('quem fica sozinho e o mono de um lado só', () => {
  it('Click e Guia ficam sozinhos (cada um, mesmo com dois), e a família de uma faixa só também', async () => {
    const defs: TrackDef[] = [
      { id: 'k1', name: 'Click', sides: [signal(1, 100)] }, { id: 'k2', name: 'Click - No Drums', sides: [signal(2, 100)] },
      { id: 'g1', name: 'Guia', sides: [signal(3, 100)] }, { id: 'g2', name: 'Voz Guia 2', sides: [signal(4, 100)] },
      { id: 'b', name: 'Baixo', sides: [signal(5, 100)] }, { id: 'd1', name: 'Kick', sides: [signal(6, 100)] }, { id: 'd2', name: 'Snare', sides: [signal(7, 100)] },
    ]
    const { out, specs } = await assemble(defs)
    expect(specs.map((s) => s.id)).toEqual(['k1', 'k2', 'g1', 'g2', 'b', groupChannelId(SONG, 'bateria')])
    expect(out.familyAssembly!.groupOf).toEqual({ d1: groupChannelId(SONG, 'bateria'), d2: groupChannelId(SONG, 'bateria') })
    expect(specs.slice(0, 5).map((s) => s.name)).toEqual(['Click', 'Click - No Drums', 'Guia', 'Voz Guia 2', 'Baixo'])
  })

  it('a faixa sozinha de lados iguais vira 1 lado (com o panner em 2 explícito); a mono do arquivo segue como hoje; a estéreo de verdade fica', async () => {
    const same = signal(1, 500)
    const defs: TrackDef[] = [
      { id: 'iguais', name: 'Violao', sides: [same, Float32Array.from(same)] },
      { id: 'mono', name: 'Guitarra', sides: [signal(2, 500)] },
      { id: 'estereo', name: 'Baixo', sides: [signal(3, 500), signal(4, 500)] },
    ]
    for (const shouldGroup of [() => true, () => false]) {
      const { specs } = await assemble(defs, { shouldGroup })
      const by = (id: string) => specs.find((s) => s.id === id)!
      expect(by('iguais').buffer.numberOfChannels).toBe(1)
      expect(by('iguais').upmix).toBe(true)
      expect(Array.from(by('iguais').buffer.getChannelData(0))).toEqual(Array.from(same))
      expect(by('mono').buffer.numberOfChannels).toBe(1)
      expect(by('mono').upmix).toBe(false)
      expect(by('estereo').buffer.numberOfChannels).toBe(2)
      expect(by('estereo').upmix).toBe(false)
    }
  })

  it('lados quase iguais (MP3): abaixo de um passo de 16 bits vira a média; a partir dele, fica estéreo', async () => {
    const l = signal(1, 300)
    const near = Float32Array.from(l, (v, i) => (i === 150 ? v + SAME_SIDES_TOLERANCE * 0.5 : v))
    const far = Float32Array.from(l, (v, i) => (i === 150 ? v + SAME_SIDES_TOLERANCE * 1.01 : v))
    const { specs } = await assemble([{ id: 'a', name: 'Violao', sides: [l, near] }, { id: 'b', name: 'Guitarra', sides: [l, far] }])
    const a = specs.find((s) => s.id === 'a')!
    expect(a.upmix).toBe(true)
    expect(a.buffer.getChannelData(0)[150]).toBeCloseTo((l[150] + near[150]) / 2, 7)
    expect(specs.find((s) => s.id === 'b')!.buffer.numberOfChannels).toBe(2)
  })

  it('o som da faixa de lados iguais com 1 lado e o panner em 2 é o de hoje, em qualquer pan', async () => {
    const same = signal(3, 400)
    const { specs } = await assemble([{ id: 'v', name: 'Violao', sides: [same, Float32Array.from(same)] }])
    const sp = specs[0]
    for (const pan of [-1, -0.5, 0, 0.3, 1]) {
      const today = panned([same, same], pan, 1)
      const now = panned(sidesOf(sp.buffer), pan, 1, sp.upmix)
      expect(maxDiff(today[0], now[0]), `pan ${pan}`).toBe(0)
      expect(maxDiff(today[1], now[1]), `pan ${pan}`).toBe(0)
      // Sem o upmix (panner de 1 canal), cairia 3 dB no centro: o teste do teste.
      if (pan === 0) expect(maxDiff(today[0], panned(sidesOf(sp.buffer), pan, 1, false)[0])).toBeGreaterThan(0.01)
    }
  })

  it('faixa de mais de 2 lados ou em outra taxa não entra no grupo: fica sozinha, como hoje', async () => {
    const defs: TrackDef[] = [
      { id: 'd1', name: 'Kick', sides: [signal(1, 100)] },
      { id: 'd2', name: 'Snare', sides: [signal(2, 100), signal(3, 100), signal(4, 100)] },
      { id: 'd3', name: 'Hihat', sides: [signal(5, 100)], rate: 44100 },
      { id: 'd4', name: 'Tom', sides: [signal(6, 100)] },
    ]
    const { out, specs } = await assemble(defs)
    expect(specs.map((s) => s.id)).toEqual([groupChannelId(SONG, 'bateria'), 'd2', 'd3'])
    expect(Object.keys(out.familyAssembly!.groupOf)).toEqual(['d1', 'd4'])
  })
})

describe('uma faixa por vez, o tom, a duração, os pedaços e o andamento', () => {
  it('lê, decodifica e soma uma faixa antes de ler a próxima (no máximo uma decodificada solta)', async () => {
    const log: string[] = []
    let yields = 0
    const { stats } = await assemble(MUSIC, { log, yieldSlice: () => { log.push('cedeu'); yields++; return Promise.resolve() } })
    expect(stats.maxInFlight).toBe(1)
    const reads = log.filter((e) => e.startsWith('leu:'))
    expect(reads).toEqual(MUSIC.map((d) => `leu:${d.id}`))
    // Entre decodificar uma faixa e ler a próxima, a soma dela (os pedaços que cedem a vez) já aconteceu.
    for (let i = 0; i + 1 < MUSIC.length; i++) {
      const dec = log.indexOf(`decodificou:${MUSIC[i].id}`)
      const next = log.indexOf(`leu:${MUSIC[i + 1].id}`)
      expect(dec).toBeLessThan(next)
      if (['d', 'pe', 'bx', 'sb', 'te', 'pi'].includes(MUSIC[i].id)) expect(log.slice(dec, next)).toContain('cedeu')
    }
    expect(yields).toBeGreaterThan(0)
  })

  it('o tom sai da faixa principal (a primeira Normal que abre), antes de ela entrar no grupo', async () => {
    const log: string[] = []
    const seen: AudioBuffer[] = []
    const { out } = await assemble(MUSIC, {
      log,
      keyOf: (b) => { seen.push(b); log.push('tom'); return 'G' },
    })
    expect(out.detectedKey).toBe('G')
    expect(seen).toHaveLength(1)
    // A Bateria (a primeira Normal) inteira, antes da leitura da faixa seguinte.
    expect(Array.from(seen[0].getChannelData(0))).toEqual(Array.from(def('d').sides![0]))
    expect(log.indexOf('tom')).toBeGreaterThan(log.indexOf('decodificou:d'))
    expect(log.indexOf('tom')).toBeLessThan(log.indexOf('leu:pe'))
    // A principal que não abre: vale a próxima Normal, como o pickMainChannel nas que decodificaram.
    const semBateria = MUSIC.map((d) => (d.id === 'd' ? { ...d, fail: true } : d))
    const seen2: AudioBuffer[] = []
    const r2 = await assemble(semBateria, { keyOf: (b) => { seen2.push(b); return 'A' }, onTrackError: () => {} })
    expect(r2.out.detectedKey).toBe('A')
    expect(Array.from(seen2[0].getChannelData(0))).toEqual(Array.from(def('pe').sides![0]))
    // Sem keyOf (o tom já é conhecido), nada é detectado.
    expect('detectedKey' in (await assemble(MUSIC)).out).toBe(false)
    // Só Click e Guia: sem faixa principal, tom nulo.
    expect((await assemble([def('k'), def('gu')], { keyOf: () => 'C' })).out.detectedKey).toBe(null)
  })

  it('a duração é a da maior faixa, e o grupo cresce até a maior faixa dele', async () => {
    const defs: TrackDef[] = [
      { id: 'k', name: 'Click', sides: [signal(1, 1000)] },
      { id: 'd1', name: 'Kick', sides: [signal(2, 1000)] },
      { id: 'd2', name: 'Snare', sides: [signal(3, 2400)], mix: { volume: 0.5 } },
      { id: 'd3', name: 'Hihat', sides: [signal(4, 1800), signal(5, 1800)] },
    ]
    for (const cls of ['fixo', 'knob'] as const) {
      const { out, specs } = await assemble(defs, { panClass: cls })
      expect(out.duration).toBeCloseTo(2400 / SR, 12)
      const g = specs.find((s) => s.id === groupChannelId(SONG, 'bateria'))!
      expect(g.buffer.length).toBe(2400)
      // O começo do Kick continua lá depois de o grupo crescer.
      const kick = signal(2, 1000)
      const snare = signal(3, 2400)
      const [h0, h1] = [signal(4, 1800), signal(5, 1800)]
      if (cls === 'fixo') {
        const x = g.buffer.getChannelData(0)
        expect(x[10]).toBeCloseTo(kick[10] + 0.5 * snare[10] + h0[10] + h1[10], 6)
        expect(x[2000]).toBeCloseTo(0.5 * snare[2000], 6)
      } else {
        expect(g.buffer.getChannelData(1)[1500]).toBeCloseTo(0.5 * snare[1500] * Math.SQRT1_2 + h1[1500], 6)
      }
    }
  })

  it('a soma vai em pedaços que cedem a vez à tela', async () => {
    const n = 100_000
    let asked = 0, waited = 0
    const yieldSlice = () => { asked++; return new Promise<void>((r) => setTimeout(() => { waited++; r() }, 0)) }
    await assemble([{ id: 'd1', name: 'Kick', sides: [signal(1, n)] }, { id: 'd2', name: 'Snare', sides: [signal(2, n), signal(3, n)] }], { yieldSlice })
    // Dois membros de 100 mil amostras em pedaços de 16.384: pelo menos 7 pedaços cada.
    expect(asked).toBeGreaterThanOrEqual(14)
    expect(waited).toBe(asked)
  })

  it('andamento "N de 17": uma a mais por faixa, também a que falha', async () => {
    const names = ['Click', 'Guia', 'Bateria', 'Percussao', 'Baixo', 'Synth Bass', 'Violao 1', 'Violao 2', 'Violao 3',
      'Guitarra 1', 'Guitarra 2', 'Guitarra 3', 'Guitarra 4', 'Teclado 1', 'Teclado 2', 'Teclado 3', 'Piano']
    const defs: TrackDef[] = names.map((name, i) => ({ id: `t${i}`, name, sides: [signal(i, 64)], fail: i === 5 }))
    const progress: [number, number][] = []
    const errors: string[] = []
    const { out, specs } = await assemble(defs, { onProgress: (d, t) => progress.push([d, t]), onTrackError: (s) => errors.push(s.name) })
    expect(progress).toEqual(names.map((_, i) => [i + 1, 17]))
    expect(errors).toEqual(['Synth Bass'])
    expect(out.decodedIds.size).toBe(16)
    // A Boa Parte: Click, Guia e 5 grupos (o Baixo sem o Synth Bass ficou com um membro, ainda grupo).
    expect(specs.map((s) => s.name)).toEqual(['Click', 'Guia', 'Bateria', 'Baixo', 'Violões', 'Guitarras', 'Teclados'])
  })
})

describe('as originais, a mistura salva dos grupos e a decisão de juntar', () => {
  it('na restauração (keepFailed) o membro que não abriu fica nas originais e no grupo; no carregamento, sai', async () => {
    const defs = MUSIC.map((d) => (d.id === 'pe' || d.id === 'gt' ? { ...d, fail: true } : d))
    const kept = (await assemble(defs, { keepFailed: true, onTrackError: () => {} })).out.familyAssembly!
    expect(kept.originals.map((c) => c.id)).toEqual(MUSIC.map((d) => d.id))
    expect(kept.originals).toEqual(MUSIC.map(saved))
    expect(kept.groupOf.pe).toBe(groupChannelId(SONG, 'bateria'))
    // A Guitarra é sozinha: não entra no groupOf (sai do registro no save, como hoje).
    expect('gt' in kept.groupOf).toBe(false)
    const dropped = (await assemble(defs, { keepFailed: false, onTrackError: () => {} })).out.familyAssembly!
    expect(dropped.originals.map((c) => c.id)).toEqual(MUSIC.filter((d) => d.id !== 'pe' && d.id !== 'gt').map((d) => d.id))
    expect('pe' in dropped.groupOf).toBe(false)
  })

  it('a mistura salva dos grupos (familyMix) vale nos canais dos grupos', async () => {
    const { specs } = await assemble(MUSIC, { familyMix: { bateria: { volume: 0.4, muted: true, pan: -0.5, bus: '2' }, teclados: { volume: 1.2, muted: false } } })
    expect(specs.find((s) => s.id === groupChannelId(SONG, 'bateria'))).toMatchObject({ volume: 0.4, muted: true, pan: -0.5, bus: '2', soloed: false })
    expect(specs.find((s) => s.id === groupChannelId(SONG, 'teclados'))).toMatchObject({ volume: 1.2, muted: false, pan: 0, bus: '1/2' })
    expect(specs.find((s) => s.id === groupChannelId(SONG, 'baixo'))).toMatchObject({ volume: 1, muted: false, pan: 0, bus: '1/2' })
  })

  it('sem juntar (a música cabe): faixa por faixa, sem campo de execução; a decisão vem com a duração da primeira que abriu', async () => {
    const asked: number[] = []
    const defs = MUSIC.map((d) => (d.id === 'k' ? { ...d, fail: true } : d))
    const { out, specs } = await assemble(defs, { shouldGroup: (s) => { asked.push(s); return false }, onTrackError: () => {} })
    expect(asked).toEqual([N / SR])
    expect(out.familyAssembly).toBeUndefined()
    expect(specs.map((s) => s.id)).toEqual(MUSIC.filter((d) => d.id !== 'k').map((d) => d.id))
    // Nada decodificou: nem chama a decisão.
    const none = await assemble([{ ...def('d'), fail: true }], { shouldGroup: () => { throw new Error('não devia') }, onTrackError: () => {} })
    expect(none.out.channels).toEqual([])
  })

  it('o grupo leva o nome do GROUPS e a ordem das faixas, no lugar do primeiro membro', async () => {
    const defs: TrackDef[] = [
      { id: 'v1', name: 'Violao 1', sides: [signal(1, 50)] }, { id: 'k', name: 'Click', sides: [signal(2, 50)] },
      { id: 'v2', name: 'Violao 2', sides: [signal(3, 50)] }, { id: 'x1', name: 'Faixa 7', sides: [signal(4, 50)] },
      { id: 'x2', name: 'Sem Nome', sides: [signal(5, 50)] }, { id: 'vo1', name: 'Soprano', sides: [signal(6, 50)] }, { id: 'vo2', name: 'Vocal', sides: [signal(7, 50)] },
    ]
    const { specs } = await assemble(defs)
    expect(specs.map((s) => s.id)).toEqual([groupChannelId(SONG, 'violoes'), 'k', groupChannelId(SONG, 'outros'), groupChannelId(SONG, 'vozes')])
    expect(specs.filter((s) => s.id.includes(':grupo:')).map((s) => s.name)).toEqual([GROUPS.violoes.label, GROUPS.outros.label, GROUPS.vozes.label])
  })
})

// T5: a música grande demais pro aparelho, vista na primeira faixa (música nova, sem duração no
// registro): a montagem para ali, sem ler as outras e sem canal nenhum.
describe('grande demais (T5)', () => {
  it('para na primeira faixa que abriu: nada mais é lido, sem canais nem campo de execução', async () => {
    const log: string[] = []
    const asked: number[] = []
    const progress: [number, number][] = []
    const defs = MUSIC.map((d) => (d.id === 'k' ? { ...d, fail: true } : d))
    const { out, specs, stats } = await assemble(defs, {
      log, tooBig: (s) => { asked.push(s); return true }, shouldGroup: () => { throw new Error('não devia') },
      onTrackError: () => {}, onProgress: (d, t) => progress.push([d, t]),
    })
    expect(out.tooBig).toBe(true)
    expect(out.channels).toEqual([])
    expect(out.familyAssembly).toBeUndefined()
    expect(specs).toEqual([])
    expect(asked).toEqual([N / SR])
    // O Click não abriu; a Guia abriu e decidiu: nada depois dela.
    expect(log).toEqual(['leu:k', 'leu:gu', 'decodificou:gu'])
    expect(stats.decodes).toBe(2)
    expect(progress).toEqual([[1, MUSIC.length], [2, MUSIC.length]])
  })

  it('cabe: segue como antes, com a decisão de juntar depois', async () => {
    const { out } = await assemble(MUSIC, { tooBig: () => false })
    expect(out.tooBig).toBeUndefined()
    expect(out.familyAssembly).toBeDefined()
  })
})
