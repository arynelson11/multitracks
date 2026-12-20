// @vitest-environment jsdom
// Biblioteca de separações na nuvem (plano pago). Quem acabou de virar pago ainda tem as separações só
// no aparelho: a lista leva elas pra nuvem uma vez, antes de ler.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { separationTable as table } from './separation/fakeSeparationTable'
import type { SavedSeparation } from './useSeparationLibrary'

const idb = vi.hoisted(() => new Map<string, unknown>())
vi.mock('idb-keyval', () => ({
  get: async (k: string) => idb.get(k),
  set: async (k: string, v: unknown) => { idb.set(k, v) },
}))
vi.mock('../lib/supabase', async () => ({ supabase: { from: (await import('./separation/fakeSeparationTable')).separationTable.from } }))
vi.mock('./useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, userPlan: 'essencial_mensal', isAdmin: false }) }))

const { useSeparationLibrary } = await import('./useSeparationLibrary')

const LOCAL: SavedSeparation = {
  id: 'sep_local', songName: 'Fé', artist: '', bpm: '120', songKey: 'C', voiceCues: [], createdAt: Date.UTC(2026, 9, 10),
  stems: [{ id: 'vocals', name: 'Vocais', url: 'https://r2/v.wav', color: '#06b6d4' }],
}

afterEach(() => {
  cleanup()
  idb.clear()
  table.reset()
})

describe('as separações do aparelho de quem acabou de virar pago', () => {
  it('vão pra nuvem uma vez, com a data delas, e a lista mostra as duas', async () => {
    idb.set('sep__index', [LOCAL])
    table.save({ ...LOCAL, id: 'sep_n', songName: 'Nuvem', createdAt: Date.UTC(2026, 10, 1) })
    const first = renderHook(() => useSeparationLibrary())
    await waitFor(() => expect(first.result.current.isLoading).toBe(false))
    expect(first.result.current.separations.map((s) => s.songName).sort()).toEqual(['Fé', 'Nuvem'])
    expect(first.result.current.separations.find((s) => s.id === 'sep_local')?.createdAt).toBe(LOCAL.createdAt)
    expect(table.log).toEqual(['cria sep_local'])
    first.unmount()
    // Apagada na nuvem depois, não volta pelo que ficou no aparelho.
    table.rows = table.rows.filter((r) => r.id !== 'sep_local')
    const again = renderHook(() => useSeparationLibrary())
    await waitFor(() => expect(again.result.current.isLoading).toBe(false))
    expect(again.result.current.separations.map((s) => s.songName)).toEqual(['Nuvem'])
    expect(table.log).toEqual(['cria sep_local'])
  })
})

describe('gravar só o que mudou (a mesma separação em duas telas)', () => {
  const track = (id: string, url: string, volume = 1) => ({ id, name: id, url, color: '#fff', state: { muted: false, soloed: false, volume, pan: 0 } })
  const OPENED: SavedSeparation = {
    id: 'sep_x', songName: 'Fé', artist: 'Banda', bpm: '120', songKey: 'C', voiceCues: [], createdAt: LOCAL.createdAt,
    stems: [track('vocals', 'https://r2/v.wav'), track('drums', 'https://r2/d.wav')],
  }
  /** A lista aberta com ela, e a gravação que a tela pede ao mudar só o artista. */
  const opened = async (user = 'u1') => {
    table.save(OPENED, user)
    const { result } = renderHook(() => useSeparationLibrary())
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const save = async () => {
      let id: string | null = null
      await act(async () => { id = await result.current.saveSeparation({ ...OPENED, artist: 'Outra banda', base: OPENED }) })
      return id
    }
    return { result, save }
  }

  it('a que ficou parada só leva a mudança dela, e o que a outra tela gravou continua', async () => {
    const { result, save } = await opened()
    // A outra tela: click novo, BPM medido e a bateria mais baixa.
    table.save({ ...OPENED, bpm: '136', stems: [track('vocals', 'https://r2/v.wav'), track('drums', 'https://r2/d.wav', 0.4), track('click', 'https://r2/click_2.wav', 0.8)] })
    expect(await save()).toBe('sep_x')
    expect(table.get('sep_x')).toMatchObject({ artist: 'Outra banda', bpm: '136' })
    expect(table.get('sep_x').stems.map((s) => [s.id, s.state?.volume])).toEqual([['vocals', 1], ['drums', 0.4], ['click', 0.8]])
    expect(table.log).toEqual(['muda sep_x'])
    // A lista mostra o que ficou no registro, não o que esta tela mandou.
    expect(result.current.separations.find((s) => s.id === 'sep_x')).toMatchObject({ artist: 'Outra banda', bpm: '136', createdAt: LOCAL.createdAt })
  })

  it('se a outra tela grava bem no meio, junta de novo em cima do que ela gravou', async () => {
    const { save } = await opened()
    table.between = [() => table.save({ ...OPENED, bpm: '136' })]
    expect(await save()).toBe('sep_x')
    expect(table.get('sep_x')).toMatchObject({ artist: 'Outra banda', bpm: '136' })
  })

  it('com a outra tela gravando sem parar, desiste e diz que não gravou, sem passar por cima', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { save } = await opened()
    table.between = Array.from({ length: 40 }, (_, k) => () => table.save({ ...OPENED, bpm: String(60 + k) }))
    expect(await save()).toBeNull()
    expect(table.get('sep_x').artist).toBe('Banda')
  })

  it('a que foi excluída em outra tela não volta, nem quando ela sai bem no meio da gravação', async () => {
    const { save } = await opened()
    table.between = [() => { table.rows = [] }]
    expect(await save()).toBeNull()
    expect(await save()).toBeNull()
    expect(table.rows).toEqual([])
    expect(table.log).toEqual([])
  })

  it('sem conseguir ler o registro não grava nada: passar por cima dele era o defeito', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { save } = await opened()
    table.offline = true
    expect(await save()).toBeNull()
    expect(table.log).toEqual([])
    table.offline = false
    expect(await save()).toBe('sep_x')
  })

  it('a de outra pessoa com a mesma id não é lida nem mudada', async () => {
    const { save } = await opened('outra-pessoa')
    expect(await save()).toBeNull()
    expect(table.get('sep_x').artist).toBe('Banda')
  })

  it('a separação nova (sem base) continua sendo criada', async () => {
    const { result } = renderHook(() => useSeparationLibrary())
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    await act(async () => { expect(await result.current.saveSeparation(OPENED)).toBe('sep_x') })
    expect(table.log).toEqual(['cria sep_x'])
    expect(table.get('sep_x')).toMatchObject({ user_id: 'u1', song_name: 'Fé' })
  })
})
