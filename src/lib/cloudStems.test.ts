// A lista das faixas de uma música da Biblioteca (v1.4.27-fix, item 13): o fetchStems devolvia lista
// vazia quando a rede falhava, e a Biblioteca dizia "Nenhuma multitrack encontrada." com o Wi-Fi ruim.
import { afterEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({ reply: { data: null as unknown, error: null as { message: string } | null, status: 200 } }))
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
    from: () => ({ select: () => ({ eq: () => ({ order: async () => fake.reply }) }) }),
  }),
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

async function loadSupabase() {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://exemplo.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'chave-de-teste')
  vi.resetModules()
  return await import('./supabase')
}

describe('fetchStems (v1.4.27-fix, item 13)', () => {
  it('a lista que vem, na ordem; a lista vazia de verdade continua vazia', async () => {
    const { fetchStems } = await loadSupabase()
    fake.reply = { data: [{ id: 'a' }, { id: 'b' }], error: null, status: 200 }
    expect((await fetchStems('s1')).map((s) => s.id)).toEqual(['a', 'b'])
    fake.reply = { data: [], error: null, status: 200 }
    expect(await fetchStems('s1')).toEqual([])
  })

  it('a rede que falha (status 0) e o servidor que recusa lançam o erro com o status, em vez de lista vazia', async () => {
    const { fetchStems } = await loadSupabase()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    fake.reply = { data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 }
    await expect(fetchStems('s1')).rejects.toMatchObject({ status: 0 })
    fake.reply = { data: null, error: { message: 'JWT expired' }, status: 401 }
    await expect(fetchStems('s1')).rejects.toMatchObject({ status: 401 })
    errors.mockRestore()
  })
})
