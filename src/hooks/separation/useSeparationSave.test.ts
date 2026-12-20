// @vitest-environment jsdom
// Gravar a separação aberta (plano de 2026-12-20, regra 7): 800 ms depois da última mudança e ao sair,
// sempre com a data dela, nunca sem faixa na nuvem, uma gravação por vez, e nunca duas separações.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { separation, stemUrl } from './separationTestKit'
import { forgetUnsaved, unsavedSeparation, useSeparationSave, type SaveSeparation, type SeparationData } from './useSeparationSave'
import type { SeparationSource, SessionStem } from './useSeparationTracks'

type Saved = Parameters<SaveSeparation>[0]

const SOURCE = separation(['vocals', 'drums'])
const NEW = separation(['vocals', 'drums'], { id: null })
const remote = (id: string): SessionStem => ({ id, name: id, url: stemUrl(id), color: '#06b6d4', key: stemUrl(id), thumb: `onda-${id}` })
const local = (id: string, key: string): SessionStem => ({ id, name: id, url: `blob:local/${key}`, color: '#e2e8f0', key })
const MIX: SeparationData['mix'] = {
  vocals: { volume: 0.5, pan: -0.2, muted: false, soloed: false }, drums: { volume: 1, pan: 0, muted: true, soloed: false },
  metronome: { volume: 0.8, pan: 0, muted: false, soloed: false }, voiceguide: { volume: 0.9, pan: 0, muted: false, soloed: false },
}
const FIRST: SeparationData = { songName: 'Canção de Teste', artist: 'Banda de Teste', bpm: '98', songKey: 'G', stems: [remote('vocals'), remote('drums')], mix: MIX, cues: [] }
const data = (over: Partial<SeparationData>): SeparationData => ({ ...FIRST, ...over })

let save: Mock<SaveSeparation>
const saved = (n = -1): Saved => save.mock.calls.at(n)![0]

beforeEach(() => {
  vi.useFakeTimers()
  save = vi.fn<SaveSeparation>(async (d) => d.id ?? 'sep_criada_pela_biblioteca')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { cleanup(); forgetUnsaved('sep_1'); vi.useRealTimers() })

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
function open(source: SeparationSource = SOURCE, first: SeparationData = FIRST) {
  const hook = renderHook(({ d }) => useSeparationSave(source, d, save), { initialProps: { d: first } })
  return { hook, now: () => hook.result.current, change: (d: SeparationData) => hook.rerender({ d }), close: () => hook.unmount() }
}
/** Gravações que só terminam quando o teste manda. */
function holdSaves() {
  const ends: ((id: string | null) => void)[] = []
  save.mockImplementation(() => new Promise((r) => { ends.push(r) }))
  return ends
}

describe('gravar sozinha', () => {
  it('abrir uma separação guardada não grava nada: ela já está salva', async () => {
    const s = open()
    expect(s.now()).toMatchObject({ id: 'sep_1', state: 'salvo', saved: true })
    await wait(5000)
    expect(save).not.toHaveBeenCalled()
  })

  it('grava 800 ms depois da última mudança, uma vez só, com o último estado', async () => {
    const s = open()
    s.change(data({ songKey: 'A' }))
    expect(s.now().state).toBe('salvando')
    await wait(700)
    s.change(data({ songKey: 'B' }))
    await wait(799)
    expect(save).not.toHaveBeenCalled()
    await wait(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(saved()).toMatchObject({ songName: 'Canção de Teste', artist: 'Banda de Teste', bpm: '98', songKey: 'B' })
    expect(s.now().state).toBe('salvo')
    await wait(5000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('vão só as faixas que estão na nuvem, cada uma com o mixer e a miniatura dela', async () => {
    const s = open()
    s.change(data({ stems: [local('metronome', 'click_1.wav'), remote('vocals'), remote('drums')] }))
    await wait(800)
    expect(saved().stems).toEqual([
      { id: 'vocals', name: 'vocals', url: stemUrl('vocals'), color: '#06b6d4', state: MIX.vocals, thumb: 'onda-vocals' },
      { id: 'drums', name: 'drums', url: stemUrl('drums'), color: '#06b6d4', state: MIX.drums, thumb: 'onda-drums' },
    ])
  })

  it('nunca grava sem nenhuma faixa na nuvem: nem sozinha, nem tocando no aviso, nem ao sair', async () => {
    const s = open()
    s.change(data({ stems: [local('metronome', 'click_1.wav')] }))
    await wait(800)
    expect(s.now().state).toBe('falhou')
    let ok: boolean | undefined
    await act(async () => { ok = await s.now().now() })
    expect(ok).toBe(false)
    s.close()
    await wait(5000)
    expect(save).not.toHaveBeenCalled()
  })

  it('usa o gravar de agora: com o plano mudado no meio, a separação vai pro lugar novo', async () => {
    const s = open()
    s.change(data({ songKey: 'A' }))
    const before = save
    save = vi.fn<SaveSeparation>(async () => 'sep_1')
    s.change(data({ songKey: 'B' }))
    await wait(800)
    expect(before).not.toHaveBeenCalled()
    expect(saved()).toMatchObject({ songKey: 'B' })
  })
})

describe('a ordem', () => {
  it('uma gravação por vez, na ordem, também quando a de antes falha', async () => {
    const ends = holdSaves()
    const s = open()
    s.change(data({ songKey: 'A' }))
    await wait(800)
    s.change(data({ songKey: 'B' }))
    await wait(800)
    s.change(data({ songKey: 'C' }))
    await wait(800)
    expect(save.mock.calls.map(([d]) => d.songKey)).toEqual(['A'])
    await act(async () => { ends[0](null) })
    expect(save.mock.calls.map(([d]) => d.songKey)).toEqual(['A', 'B'])
    await act(async () => { ends[1]('sep_1') })
    expect(save.mock.calls.map(([d]) => d.songKey)).toEqual(['A', 'B', 'C'])
    await act(async () => { ends[2]('sep_1') })
    expect(s.now().state).toBe('salvo')
  })

  it('mudou enquanto gravava: continua em Salvando até o último estado ir', async () => {
    const ends = holdSaves()
    const s = open()
    s.change(data({ songKey: 'A' }))
    await wait(800)
    s.change(data({ songKey: 'B' }))
    await act(async () => { ends[0]('sep_1') })
    expect(s.now().state).toBe('salvando')
    await wait(800)
    await act(async () => { ends[1]('sep_1') })
    expect(s.now().state).toBe('salvo')
    expect(saved()).toMatchObject({ songKey: 'B' })
  })
})

describe('sair e reabrir antes de a gravação chegar', () => {
  it('o que ainda não chegou fica à mão até chegar, com o ponto de partida; a fila de antes não esconde o mais novo', async () => {
    const ends = holdSaves()
    const s = open()
    expect(unsavedSeparation('sep_1')).toBeNull()
    s.change(data({ songKey: 'A' }))
    await wait(800)
    s.change(data({ songKey: 'B' }))
    s.close()
    expect(save).toHaveBeenCalledTimes(1)
    expect(unsavedSeparation('sep_1')).toMatchObject({ songKey: 'B', createdAt: SOURCE.createdAt, saved: { songKey: 'G' } })
    await act(async () => { ends[0]('sep_1') })
    expect(unsavedSeparation('sep_1')).toMatchObject({ songKey: 'B' })
    await act(async () => { ends[1]('sep_1') })
    expect(unsavedSeparation('sep_1')).toBeNull()
  })

  it('a que não gravou continua à mão, e reaberta assim ela já nasce por gravar', async () => {
    save.mockResolvedValue(null)
    const s = open()
    s.change(data({ songKey: 'A' }))
    s.close()
    await wait(0)
    const back = unsavedSeparation('sep_1')!
    expect(back.songKey).toBe('A')
    save.mockResolvedValue('sep_1')
    const again = open(back, data({ songKey: 'A' }))
    expect(again.now().state).toBe('salvando')
    await wait(800)
    expect(saved()).toMatchObject({ songKey: 'A', base: { songKey: 'G' } })
    expect(again.now()).toMatchObject({ state: 'salvo', saved: true })
  })
})

describe('quando não grava', () => {
  it.each([['a biblioteca diz que não gravou', async () => null], ['a gravação quebra', async () => { throw new Error('sem internet') }]])(
    '%s: mostra que falhou, e tocar no aviso grava a mesma separação na hora', async (_, bad) => {
      save.mockImplementationOnce(bad)
      const s = open()
      s.change(data({ songKey: 'A' }))
      await wait(800)
      expect(s.now().state).toBe('falhou')
      let ok: boolean | undefined
      await act(async () => { ok = await s.now().now() })
      expect(ok).toBe(true)
      expect(s.now().state).toBe('salvo')
      expect(save.mock.calls.map(([d]) => d.id)).toEqual(['sep_1', 'sep_1'])
    })

  it('não fica insistindo sozinha; a próxima mudança tenta de novo', async () => {
    save.mockResolvedValueOnce(null)
    const s = open()
    s.change(data({ songKey: 'A' }))
    await wait(60_000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(s.now().state).toBe('falhou')
    s.change(data({ songKey: 'B' }))
    await wait(800)
    expect(s.now().state).toBe('salvo')
  })

  it('recém-feita que não gravou: abre em falhou, tenta de novo sozinha e nunca vira duas separações', async () => {
    save.mockResolvedValueOnce(null)
    const s = open(NEW)
    const { id } = s.now()
    expect(id).toBeTruthy()
    expect(s.now()).toMatchObject({ state: 'falhou', saved: false })
    await wait(800)
    expect(s.now()).toMatchObject({ state: 'falhou', saved: false })
    await act(async () => { await s.now().now() })
    expect(s.now()).toMatchObject({ id, state: 'salvo', saved: true })
    s.change(data({ songKey: 'A' }))
    await wait(800)
    s.close()
    await wait(0)
    expect(save).toHaveBeenCalledTimes(3)
    for (const [d] of save.mock.calls) expect(d).toMatchObject({ id, createdAt: NEW.createdAt })
    // Sem registro ainda, é criar; depois, é mudar o que existe.
    expect(save.mock.calls.map(([d]) => d.base !== undefined)).toEqual([false, false, true])
  })
})

describe('ao sair', () => {
  it('grava na hora, com o que mudou por último e com a data dela', async () => {
    const s = open()
    s.change(data({ songKey: 'A' }))
    s.close()
    await wait(0)
    expect(save).toHaveBeenCalledTimes(1)
    expect(saved()).toMatchObject({ id: 'sep_1', createdAt: SOURCE.createdAt, songKey: 'A' })
    // A espera de 800 ms não grava de novo por trás.
    await wait(5000)
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('a tela que só olhou não grava nada: outra aba, ou o celular, pode ter mudado a separação enquanto isso', async () => {
    const s = open()
    // Mudou e voltou ao que era, e um canal que nem chegou a subir: também não é mudança.
    s.change(data({ songKey: 'A' }))
    s.change(data({ stems: [local('metronome', 'click_1.wav'), remote('vocals'), remote('drums')].map((x) => ({ ...x, thumb: undefined })), mix: {} }))
    s.close()
    await wait(5000)
    expect(save).not.toHaveBeenCalled()
  })

  it('cada gravação leva de onde a tela partiu, pra biblioteca pôr só a diferença em cima do registro de agora', async () => {
    const s = open()
    s.change(data({ songKey: 'A' }))
    await wait(800)
    expect(saved().base).toMatchObject({ id: 'sep_1', songKey: 'G' })
    s.change(data({ songKey: 'B' }))
    await wait(800)
    expect(saved().base).toMatchObject({ songKey: 'A' })
    // A que não gravou não vira ponto de partida.
    save.mockResolvedValueOnce(null)
    s.change(data({ songKey: 'C' }))
    await wait(800)
    s.change(data({ songKey: 'D' }))
    await wait(800)
    expect(saved()).toMatchObject({ songKey: 'D', base: { songKey: 'B' } })
  })

  it('com uma gravação no ar, a de saída vai depois dela', async () => {
    const ends = holdSaves()
    const s = open()
    s.change(data({ songKey: 'A' }))
    await wait(800)
    s.change(data({ songKey: 'B' }))
    s.close()
    await wait(0)
    expect(save).toHaveBeenCalledTimes(1)
    ends[0]('sep_1')
    await wait(0)
    expect(save.mock.calls.map(([d]) => d.songKey)).toEqual(['A', 'B'])
  })

  const CLICK = 'click_1.wav'
  const GUIDE = 'voz_guia_1.wav'
  const withChannels = data({ stems: [local('metronome', CLICK), local('voiceguide', GUIDE), remote('vocals'), remote('drums')] })
  const urls = (d: Saved) => Object.fromEntries(d.stems.map((x) => [x.id, x.url]))

  it('o canal que termina de subir depois de a tela fechar ainda é gravado, com a data e o mixer', async () => {
    const s = open()
    s.change(withChannels)
    const { late } = s.now()
    s.close()
    await wait(0)
    expect(Object.keys(urls(saved()))).toEqual(['vocals', 'drums'])
    late('metronome', CLICK, 'https://r2/click.wav')
    await wait(0)
    expect(saved()).toMatchObject({ id: 'sep_1', createdAt: SOURCE.createdAt })
    expect(saved().stems[0]).toMatchObject({ id: 'metronome', url: 'https://r2/click.wav', state: MIX.metronome })
  })

  it('click e voz guia que terminam de subir depois de fechar: o segundo não apaga o primeiro', async () => {
    const s = open()
    s.change(withChannels)
    const { late } = s.now()
    s.close()
    late('metronome', CLICK, 'https://r2/click.wav')
    late('voiceguide', GUIDE, 'https://r2/guia.wav')
    await wait(0)
    expect(urls(saved())).toEqual({ metronome: 'https://r2/click.wav', voiceguide: 'https://r2/guia.wav', vocals: stemUrl('vocals'), drums: stemUrl('drums') })
  })

  it('o envio de um click que já foi trocado por outro não entra', async () => {
    const s = open()
    s.change(withChannels)
    const { late } = s.now()
    s.close()
    await wait(0)
    const before = save.mock.calls.length
    late('metronome', 'click_0.wav', 'https://r2/velho.wav')
    await wait(0)
    expect(save).toHaveBeenCalledTimes(before)
  })
})
