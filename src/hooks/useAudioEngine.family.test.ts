// @vitest-environment jsdom
// O motor com a montagem por família (T3 do plano de 2026-11-29): no perfil de pouca memória (iPad e
// celular pelo site, também o iPad com teclado), a restauração e o carregamento passam pela montagem
// (src/audio/songAssembly.ts), uma faixa por vez; juntam as famílias só quando a música faixa por
// faixa não cabe no teto (ou com a chave de teste "on-group"); o registro guarda sempre as faixas
// originais e a mistura dos grupos à parte. No computador nada muda (os outros testes do motor).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { asFake, createFakeAudioContext, FakeAudioBuffer } from '../test/fakeAudio'
import { groupChannelId, isGroupChannelId } from '../lib/familyGroups'
import { MEMORY_PROFILE_KEY } from '../lib/memoryProfile'
import { REPERTOIRE_SCHEMA_VERSION, type SavedSong } from '../lib/repertoireSchema'
import { useAudioEngine } from './useAudioEngine'

const SR = 48000

const mem = vi.hoisted(() => ({
  db: new Map<string, unknown>(),
  settings: {} as Record<string, unknown>,
  metaGate: null as Promise<void> | null,
  // Conteúdo do arquivo -> os lados que o decode devolve.
  audio: new Map<string, Float32Array[]>(),
  failDecode: null as RegExp | null,
  inFlight: 0,
  maxInFlight: 0,
  decoded: [] as string[],
  // O buffer que o detectKey recebeu (o tom da faixa principal).
  keyBuffers: [] as AudioBuffer[],
}))

const isMetaKey = (key: string) => key.startsWith('mt_meta_playlist')
vi.mock('idb-keyval', () => ({
  get: async (key: string) => {
    if (isMetaKey(key) && mem.metaGate) await mem.metaGate
    return isMetaKey(key) ? structuredClone(mem.db.get(key)) : mem.db.get(key)
  },
  set: async (key: string, value: unknown) => { mem.db.set(key, isMetaKey(key) ? structuredClone(value) : value) },
  del: async (key: string) => { mem.db.delete(key) },
  keys: async () => [...mem.db.keys()],
}))
vi.mock('tone', () => ({ setContext: () => {} }))
vi.mock('signalsmith-stretch', async () => {
  const { FakeWorkletNode } = await import('../test/fakeAudio')
  return {
    default: async (ctx: BaseAudioContext) => Object.assign(new FakeWorkletNode(ctx, 'signalsmith-stretch'), {
      start: async () => {}, stop: async () => {}, schedule: async () => {}, latency: async () => 0.12,
    }),
  }
})
vi.mock('../contexts/SettingsContext', () => ({ useSettings: () => ({ settings: mem.settings, updateSetting: () => {} }) }))
vi.mock('../lib/AudioAnalyzer', () => ({
  detectKey: (b: AudioBuffer) => { mem.keyBuffers.push(b); return 'D' },
  generateEndlessClickTrackFromSample: async () => ({ clickBlob: new Blob(['mono']) }),
}))
vi.mock('../lib/clickLibrary', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/clickLibrary')>(),
  loadClickSelection: () => ({ type: 'Percussive', subdivision: 'quarter' }),
}))
vi.mock('../lib/offlineCache', () => ({ getCachedStem: async () => undefined, getCachedStemNames: async () => null, isSongCached: async () => false }))

// jsdom 26 não tem Blob.arrayBuffer(); o motor lê os stems com ele.
beforeAll(() => {
  if (typeof Blob.prototype.arrayBuffer === 'function') return
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(reader.error)
      reader.readAsArrayBuffer(this)
    })
  }
})

// iPadOS no Safari se apresenta como Mac; com o teclado encaixado o ponteiro é fino (o jsdom não tem
// matchMedia, então o isTouchDevice dá falso, como no iPad com teclado), mas a tela continua de toque.
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const setDevice = (ua: string, touchPoints: number) => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua })
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => touchPoints })
}

function signal(seed: number, n = 2400): Float32Array {
  const x = new Float32Array(n)
  for (let i = 0; i < n; i++) x[i] = 0.2 * Math.sin(0.011 * (i + 1) * (seed + 1))
  return x
}

let error: MockInstance<typeof console.error>
beforeEach(() => {
  localStorage.clear()
  mem.db.clear()
  mem.metaGate = null
  mem.audio.clear()
  mem.failDecode = null
  mem.inFlight = 0
  mem.maxInFlight = 0
  mem.decoded.length = 0
  mem.keyBuffers.length = 0
  mem.settings = { autoPan: false, audioDeviceId: 'default', outputs: { mode: 'split2', earOnSecond: false, multi: { vsPair: 0, click: 2, guide: 3 } } }
  localStorage.setItem('mt_legacy_pans_reset:u1', '1')
  setDevice(IPAD_AS_MAC, 5)
  vi.stubGlobal('AudioContext', function () {
    return createFakeAudioContext({
      decode: async (data) => {
        const key = new TextDecoder().decode(data)
        mem.inFlight++
        mem.maxInFlight = Math.max(mem.maxInFlight, mem.inFlight)
        await new Promise((r) => setTimeout(r, 1))
        mem.inFlight--
        if (mem.failDecode?.test(key)) throw new Error(`arquivo estragado (teste): ${key}`)
        mem.decoded.push(key)
        const sides = mem.audio.get(key) ?? [signal(99)]
        const b = new FakeAudioBuffer(sides.length, sides[0].length, SR)
        sides.forEach((x, c) => b.copyToChannel(x, c))
        return b
      },
    })
  })
  // Sem Worker, a grade não é lida (nada do click roda nestes testes).
  vi.stubGlobal('Worker', undefined)
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  error = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'userAgent')
  Reflect.deleteProperty(navigator, 'maxTouchPoints')
  localStorage.clear()
  vi.restoreAllMocks()
})

const META = 'mt_meta_playlist_u1'
const saved = () => (mem.db.get(META) as SavedSong[] | undefined) ?? []
const stemKey = (id: string) => `mt_files_u1:ch:${id}`

async function openApp() {
  const hook = renderHook(() => useAudioEngine('u1'))
  let release!: () => void
  mem.metaGate = new Promise<void>((resolve) => { release = resolve })
  let init!: Promise<void>
  await act(async () => { init = hook.result.current.initEngine() })
  await act(async () => { release(); await init })
  mem.metaGate = null
  return hook
}
type Hook = Awaited<ReturnType<typeof openApp>>

type Ch = SavedSong['channels'][number]
const ch = (id: string, name: string, extra: Partial<Ch> = {}): Ch => ({ id, name, volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2', ...extra })

// A Boa Parte do dono (17 faixas, 6:00 no registro): faixa por faixa, 2,35 GB, não cabe no iPad. Os
// buffers do teste são curtos; a decisão vale pela duração do registro.
const NAMES = ['Click', 'Guia', 'Bateria', 'Percussao', 'Baixo', 'Synth Bass', 'Violao 1', 'Violao 2', 'Violao 3',
  'Guitarra 1', 'Guitarra 2', 'Guitarra 3', 'Guitarra 4', 'Teclado 1', 'Teclado 2', 'Teclado 3', 'Piano']
const ABP_CHANNELS: Ch[] = NAMES.map((name, i) => ch(`t${i}`, name, i === 3 ? { volume: 0.5 } : i === 4 ? { pan: -0.3, muted: true } : {}))
const ABP: SavedSong = {
  id: 'abp', name: 'A Boa Parte', duration: 360, pitch: 0, originalKey: null, bpm: 72, schemaVersion: REPERTOIRE_SCHEMA_VERSION, channelOrder: 'auto',
  channels: ABP_CHANNELS,
}
function seed(songs: SavedSong[]) {
  mem.db.set(META, structuredClone(songs))
  for (const s of songs) for (const c of s.channels) {
    mem.db.set(stemKey(c.id), new File([c.id], `${c.name}.wav`, { type: 'audio/wav' }))
    if (!mem.audio.has(c.id)) mem.audio.set(c.id, [signal(Number(c.id.replace(/\D/g, '')) || 1)])
  }
}
const names = (hook: Hook, songId = 'abp') => hook.result.current.playlist.find((s) => s.id === songId)!.channels.map((c) => c.name)

describe('restauração no perfil de pouca memória', () => {
  it('iPad com teclado: o perfil liga, a música que não cabe abre com as famílias juntas, uma faixa por vez', async () => {
    seed([ABP])
    const hook = await openApp()
    expect(mem.maxInFlight).toBe(1)
    expect(mem.decoded).toEqual(ABP_CHANNELS.map((c) => c.id))
    expect(names(hook)).toEqual(['Click', 'Guia', 'Bateria', 'Baixo', 'Violões', 'Guitarras', 'Teclados'])
    const song = hook.result.current.playlist[0]
    expect(song.familyAssembly?.originals).toEqual(ABP_CHANNELS)
    expect(song.familyAssembly?.panClass).toBe('fixo')
    expect(song.familyAssembly?.groupOf.t3).toBe(groupChannelId('abp', 'bateria'))
    // O tom saiu da faixa principal (a Bateria, a primeira Normal), inteira, antes de ela entrar no grupo.
    expect(song.originalKey).toBe('D')
    expect(mem.keyBuffers).toHaveLength(1)
    expect(Array.from(mem.keyBuffers[0].getChannelData(0))).toEqual(Array.from(mem.audio.get('t2')![0]))
    // Grupo de 1 lado no lado fixo, com a soma: Bateria + 0,5 x Percussão; o Baixo mudo fica de fora.
    const bateria = song.channels.find((c) => c.id === groupChannelId('abp', 'bateria'))!
    expect(bateria.buffer.numberOfChannels).toBe(1)
    expect(bateria.buffer.getChannelData(0)[100]).toBeCloseTo(mem.audio.get('t2')![0][100] + 0.5 * mem.audio.get('t3')![0][100], 6)
    const baixo = song.channels.find((c) => c.id === groupChannelId('abp', 'baixo'))!
    expect(baixo.buffer.getChannelData(0)[100]).toBeCloseTo(mem.audio.get('t5')![0][100], 6)
    expect(song.duration).toBe(360)
    expect(error).not.toHaveBeenCalled()
  })

  it('a música que cabe abre faixa por faixa, também uma por vez; o computador abre como antes', async () => {
    const small: SavedSong = { ...ABP, id: 'pq', duration: 20 }
    seed([small])
    const ipad = await openApp()
    expect(mem.maxInFlight).toBe(1)
    expect(names(ipad, 'pq')).toHaveLength(17)
    expect(ipad.result.current.playlist[0].familyAssembly).toBeUndefined()
    cleanup()

    // No computador, nem a música grande junta: todas as faixas juntas no decode, como hoje.
    setDevice(MAC_CHROME, 0)
    mem.maxInFlight = 0
    seed([ABP])
    const mac = await openApp()
    expect(mem.maxInFlight).toBeGreaterThan(1)
    expect(names(mac)).toHaveLength(17)
    expect(mac.result.current.playlist[0].familyAssembly).toBeUndefined()
    expect(mac.result.current.playlist[0].channels.some((c) => isGroupChannelId(c.id))).toBe(false)
  })

  it('o registro guarda as originais e a mistura dos grupos; ao reabrir, a mistura volta nos grupos', async () => {
    seed([ABP])
    const first = await openApp()
    const gBat = groupChannelId('abp', 'bateria')
    const gTec = groupChannelId('abp', 'teclados')
    await act(async () => { first.result.current.updateVolume(gBat, 0.4) })
    await act(async () => { first.result.current.toggleMute(gTec) })
    await act(async () => { first.result.current.setChannelBus(gTec, '2') })
    const rec = saved()[0]
    expect(rec.channels).toEqual(ABP_CHANNELS)
    expect(rec.channels.some((c) => isGroupChannelId(c.id))).toBe(false)
    expect(rec.familyMix).toEqual({
      bateria: { volume: 0.4, muted: false }, baixo: { volume: 1, muted: false }, violoes: { volume: 1, muted: false },
      // A aba Buses põe o knob junto (saída 2 = pan +1).
      guitarras: { volume: 1, muted: false }, teclados: { volume: 1, muted: true, pan: 1, bus: '2' },
    })
    cleanup()

    const again = await openApp()
    const song = again.result.current.playlist[0]
    expect(song.channels.find((c) => c.id === gBat)).toMatchObject({ volume: 0.4, muted: false })
    expect(asFake(song.channels.find((c) => c.id === gBat)!.gainNode).gain.value).toBeCloseTo(0.4, 6)
    expect(song.channels.find((c) => c.id === gTec)).toMatchObject({ muted: true, pan: 1, bus: '2' })
    expect(asFake(song.channels.find((c) => c.id === gTec)!.gainNode).gain.value).toBe(0)
    expect(song.familyAssembly?.originals).toEqual(ABP_CHANNELS)
  })

  it('o membro que não abre fica no registro e tenta de novo; a faixa sozinha que não abre sai, como hoje', async () => {
    seed([ABP])
    mem.failDecode = /^t(7|1)$/ // Violão 2 (membro) e Guia (sozinha)
    const hook = await openApp()
    expect(names(hook)).toEqual(['Click', 'Bateria', 'Baixo', 'Violões', 'Guitarras', 'Teclados'])
    await act(async () => { hook.result.current.renameSong('abp', 'A Boa Parte') })
    expect(saved()[0].channels.map((c) => c.id)).toEqual(ABP_CHANNELS.filter((c) => c.id !== 't1').map((c) => c.id))
    expect(error).toHaveBeenCalledWith('Failed to restore channel Violao 2', expect.any(Error))
  })

  it('no celular pela chave off o perfil fica desligado: faixa por faixa, como hoje', async () => {
    localStorage.setItem(MEMORY_PROFILE_KEY, 'off')
    seed([ABP])
    const hook = await openApp()
    expect(names(hook)).toHaveLength(17)
    expect(hook.result.current.playlist[0].familyAssembly).toBeUndefined()
  })

  it('"Tudo junto" sem o pan automático: grupos de 2 lados, com o pan de cada faixa aplicado', async () => {
    mem.settings = { ...mem.settings, outputs: { mode: 'stereo', earOnSecond: false, multi: { vsPair: 0, click: 2, guide: 3 } }, autoPan: false }
    seed([{ ...ABP, channels: ABP_CHANNELS.map((c) => (c.id === 't2' ? { ...c, pan: 1 } : c)) }])
    const hook = await openApp()
    const song = hook.result.current.playlist[0]
    expect(song.familyAssembly?.panClass).toBe('knob')
    const bateria = song.channels.find((c) => c.id === groupChannelId('abp', 'bateria'))!
    expect(bateria.buffer.numberOfChannels).toBe(2)
    // Bateria mono em pan +1 (toda na direita) e Percussão mono no centro a 0,5 (0,707 nos dois lados).
    const d = mem.audio.get('t2')![0][100], p = mem.audio.get('t3')![0][100]
    expect(bateria.buffer.getChannelData(0)[100]).toBeCloseTo(0.5 * Math.SQRT1_2 * p, 6)
    expect(bateria.buffer.getChannelData(1)[100]).toBeCloseTo(d + 0.5 * Math.SQRT1_2 * p, 6)
  })
})

describe('carregamento novo no perfil', () => {
  async function load(hook: Hook, files: [string, string][], onProgress?: (d: number, t: number) => void) {
    const list = files.map(([name, content]) => new File([content], name, { type: 'audio/wav' }))
    let ok = false
    await act(async () => {
      ok = await hook.result.current.loadFiles(list as unknown as FileList, 'Nova', undefined, undefined, undefined, 90, onProgress ? { onProgress } : undefined)
    })
    return ok
  }

  it('com a chave on-group: o grupo usa o id final da música, o andamento é por faixa e a que falha sai do disco', async () => {
    localStorage.setItem(MEMORY_PROFILE_KEY, 'on-group')
    setDevice(MAC_CHROME, 0)
    const same = signal(5)
    mem.audio.set('kick', [signal(1)])
    mem.audio.set('snare', [signal(2), signal(3)])
    mem.audio.set('hat', [signal(4)])
    mem.audio.set('violao', [same, Float32Array.from(same)])
    mem.failDecode = /^hat$/
    const hook = await openApp()
    const progress: [number, number][] = []
    const ok = await load(hook, [['Click.wav', 'click'], ['Kick.wav', 'kick'], ['Snare.wav', 'snare'], ['HiHat.wav', 'hat'], ['Violao.wav', 'violao']], (d, t) => progress.push([d, t]))
    expect(ok).toBe(true)
    expect(progress).toEqual([[0, 5], [1, 5], [2, 5], [3, 5], [4, 5], [5, 5]])
    expect(mem.maxInFlight).toBe(1)
    const song = hook.result.current.playlist[0]
    expect(song.channels.map((c) => c.name)).toEqual(['Click', 'Bateria', 'Violao'])
    expect(song.channels[1].id).toBe(groupChannelId(song.id, 'bateria'))
    // Violão sozinho de lados iguais: 1 lado, panner em 2 canais explícito.
    const violao = song.channels[2]
    expect(violao.buffer.numberOfChannels).toBe(1)
    expect(asFake(violao.pannerNode)).toMatchObject({ channelCount: 2, channelCountMode: 'explicit' })
    // O registro: as faixas que abriram, como no provisório; o HiHat saiu do disco, os membros ficaram.
    const rec = saved()[0]
    expect(rec.id).toBe(song.id)
    expect(rec.channels.map((c) => c.name)).toEqual(['Click', 'Kick', 'Snare', 'Violao'])
    expect(rec.channels.some((c) => isGroupChannelId(c.id))).toBe(false)
    expect(rec.familyMix).toEqual({ bateria: { volume: 1, muted: false } })
    expect('opening' in rec).toBe(false)
    const hatId = song.familyAssembly!.originals.find((c) => c.name === 'HiHat')
    expect(hatId).toBeUndefined()
    await act(async () => { await new Promise((r) => setTimeout(r, 5)) })
    const stems = [...mem.db.keys()].filter((k) => k.startsWith('mt_files_u1:ch:'))
    expect(stems).toHaveLength(4)
    for (const c of rec.channels) expect(mem.db.has(stemKey(c.id))).toBe(true)
    // O tom veio da faixa principal (o Kick), não do grupo.
    expect(song.originalKey).toBe('D')
    expect(Array.from(mem.keyBuffers[0].getChannelData(0))).toEqual(Array.from(mem.audio.get('kick')![0]))
  })

  it('no iPad, a música nova que cabe abre faixa por faixa (uma por vez, com o mono de um lado só)', async () => {
    const same = signal(5)
    mem.audio.set('violao', [same, Float32Array.from(same)])
    const hook = await openApp()
    await load(hook, [['Click.wav', 'click'], ['Kick.wav', 'kick'], ['Snare.wav', 'snare'], ['Violao.wav', 'violao']])
    expect(mem.maxInFlight).toBe(1)
    const song = hook.result.current.playlist[0]
    expect(song.familyAssembly).toBeUndefined()
    expect(song.channels.map((c) => c.name)).toEqual(['Click', 'Kick', 'Snare', 'Violao'])
    expect(song.channels[3].buffer.numberOfChannels).toBe(1)
    expect(saved()[0].channels.map((c) => c.name)).toEqual(['Click', 'Kick', 'Snare', 'Violao'])
  })
})
