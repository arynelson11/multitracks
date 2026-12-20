// @vitest-environment jsdom
// Biblioteca de separações na nuvem (plano pago). Quem acabou de virar pago ainda tem as separações só
// no aparelho: a lista leva elas pra nuvem uma vez, antes de ler.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { SavedSeparation } from './useSeparationLibrary'

type Row = { id: string; user_id: string; song_name: string; created_at: string; [k: string]: unknown }

const mem = vi.hoisted(() => ({
  idb: new Map<string, unknown>(),
  rows: [] as Row[],
  upserts: 0,
}))
vi.mock('idb-keyval', () => ({
  get: async (k: string) => mem.idb.get(k),
  set: async (k: string, v: unknown) => { mem.idb.set(k, v) },
}))
vi.mock('../lib/supabase', () => {
  const from = () => {
    const filters: Record<string, unknown> = {}
    const matches = (r: Row) => Object.entries(filters).every(([k, v]) => r[k] === v)
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filters[k] = v; return q },
      order: async () => ({ data: mem.rows.filter(matches), error: null }),
      upsert: async (rows: Row | Row[]) => {
        mem.upserts++
        for (const r of Array.isArray(rows) ? rows : [rows]) mem.rows = [...mem.rows.filter((x) => x.id !== r.id), r]
        return { error: null }
      },
    }
    return q
  }
  return { supabase: { from } }
})
vi.mock('./useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, userPlan: 'essencial_mensal', isAdmin: false }) }))

const { useSeparationLibrary } = await import('./useSeparationLibrary')

const LOCAL: SavedSeparation = {
  id: 'sep_local', songName: 'Fé', artist: '', bpm: '120', songKey: 'C', voiceCues: [], createdAt: Date.UTC(2026, 9, 10),
  stems: [{ id: 'vocals', name: 'Vocais', url: 'https://r2/v.wav', color: '#06b6d4' }],
}

afterEach(() => {
  cleanup()
  mem.idb.clear()
  mem.rows = []
  mem.upserts = 0
})

describe('as separações do aparelho de quem acabou de virar pago', () => {
  it('vão pra nuvem uma vez, com a data delas, e a lista mostra as duas', async () => {
    mem.idb.set('sep__index', [LOCAL])
    mem.rows = [{ id: 'sep_n', user_id: 'u1', song_name: 'Nuvem', created_at: new Date(Date.UTC(2026, 10, 1)).toISOString() }]
    const first = renderHook(() => useSeparationLibrary())
    await waitFor(() => expect(first.result.current.isLoading).toBe(false))
    expect(first.result.current.separations.map((s) => s.songName).sort()).toEqual(['Fé', 'Nuvem'])
    expect(first.result.current.separations.find((s) => s.id === 'sep_local')?.createdAt).toBe(LOCAL.createdAt)
    expect(mem.upserts).toBe(1)
    first.unmount()
    // Apagada na nuvem depois, não volta pelo que ficou no aparelho.
    mem.rows = mem.rows.filter((r) => r.id !== 'sep_local')
    const again = renderHook(() => useSeparationLibrary())
    await waitFor(() => expect(again.result.current.isLoading).toBe(false))
    expect(again.result.current.separations.map((s) => s.songName)).toEqual(['Nuvem'])
    expect(mem.upserts).toBe(1)
  })
})
