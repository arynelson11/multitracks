import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createFakeDb, createRes, type FakeDb, type Row } from './fakeSupabase.js'

// O caminho inteiro com o motor MVSEP ligado: pedir, consultar e copiar a faixa.
// Banco, R2, Replicate e rede são falsos.

const USER = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const TOKEN = 'chave-secreta-mvsep'
const HASH = '20261220150000-abf70ae1fd-0a1b2c3d4e5f.mp3'
const ID = `mvsep_${HASH}`
const NOW = '2026-12-20T15:03:00.000Z'
const AUDIO = `https://r2.exemplo.com/temp/${USER}/1766_1765_Me_Faz_Viver.mp3`
const RESULT = 'https://de2.mvsep.com/storage/processed/ab/x_bs6stem_mt_0_'

const h = vi.hoisted(() => ({ create: vi.fn(), get: vi.fn(), s3: vi.fn(), isAdmin: false }))
let db: FakeDb

vi.mock('@supabase/supabase-js', () => ({ createClient: () => db }))
vi.mock('../_lib/auth.js', async (orig) => ({
  ...(await orig<typeof import('../_lib/auth.js')>()),
  verifyActiveUser: vi.fn(async () => ({ ok: true, userId: USER, email: 'musico@igreja.com', isAdmin: h.isAdmin, blocked: false })),
}))
vi.mock('replicate', () => ({ default: class { predictions = { create: h.create, get: h.get } } }))
vi.mock('@aws-sdk/client-s3', () => {
  class Command { input: unknown; constructor(input: unknown) { this.input = input } }
  return {
    S3Client: class { send = h.s3 },
    CopyObjectCommand: class extends Command { kind = 'copy' },
    GetObjectCommand: class extends Command { kind = 'get' },
    PutObjectCommand: class extends Command { kind = 'put' },
  }
})

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const mp3 = () => new Response(new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0]))
const files = ['Vocals', 'Drums', 'Bass', 'Guitar', 'Piano', 'Other', 'Instrum']
  .map((type) => ({ type, url: `${RESULT}${type.toLowerCase()}.mp3`, bytes: 10_191_978 }))
const done = () => json({ success: true, status: 'done', data: { files, date: '2026-12-20 15:02:30' } })

const net = vi.fn()
let error: MockInstance<typeof console.error>
let warn: MockInstance<typeof console.warn>
const logged = () => [...warn.mock.calls, ...error.mock.calls].flat().map(String).join(' ')

const load = {
  'separate-audio': () => import('../separate-audio.js'),
  'check-separation': () => import('../check-separation.js'),
  'upload-stem-from-url': () => import('../upload-stem-from-url.js'),
}

async function call(path: keyof typeof load, req: Record<string, unknown>) {
  const { default: handler } = await load[path]()
  const res = createRes()
  await handler({ headers: { authorization: 'Bearer x' }, query: {}, ...req } as unknown as VercelRequest, res as unknown as VercelResponse)
  return res
}
const separate = (stemCount = 6) => call('separate-audio', { method: 'POST', body: { audioUrl: AUDIO, stemCount } })
const check = (predictionId = ID) => call('check-separation', { method: 'GET', query: { predictionId } })
const copy = (sourceUrl: string) => call('upload-stem-from-url', { method: 'POST', body: { sourceUrl, key: `stems/${USER}/sep_1/vocals.mp3`, contentType: 'audio/mpeg' } })

const job = (over: Row = {}): Row => ({
  replicate_id: ID, user_id: USER, created_at: '2026-12-20T15:00:00.000Z', model: 'bs-roformer-sw', version: 'mvsep/63',
  stem_count: 6, status: 'starting', cost_recorded_at: null, ...over,
})

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(NOW))
  for (const [k, v] of Object.entries({
    VITE_SUPABASE_URL: 'https://fake.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fake', REPLICATE_API_TOKEN: 'fake-replicate',
    VITE_R2_PUBLIC_URL: 'https://r2.exemplo.com', R2_ACCOUNT_ID: 'conta', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'segredo',
    VITE_R2_BUCKET_NAME: 'balde', SEPARATION_ENGINE: 'mvsep', MVSEP_API_TOKEN: TOKEN,
  })) vi.stubEnv(k, v)
  h.isAdmin = false
  h.create.mockReset().mockResolvedValue({ id: 'pred_1', status: 'starting' })
  h.get.mockReset()
  // O R2 falso: a leitura do original devolve um MP3 sem etiqueta; gravar e copiar respondem vazio.
  h.s3.mockReset().mockImplementation(async (cmd: { kind: string }) => (cmd.kind === 'get'
    ? { Body: { transformToByteArray: async () => new Uint8Array([0xff, 0xfb, 0x90, 0x44]) } }
    : {}))
  net.mockReset().mockImplementation(async (url: string) => (url.includes('/create') ? json({ success: true, data: { hash: HASH } }) : done()))
  vi.stubGlobal('fetch', net)
  error = vi.spyOn(console, 'error').mockImplementation(() => {})
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  db = createFakeDb({
    tables: {
      profiles: [{ id: USER, plan: 'free', tokens_used: 0, tokens_period_start: '2026-12-01T03:00:00.000Z' }],
      predictions: [], fx_rates: [{ rate_date: '2026-12-18', usd_brl: 5.6787, source: 'bcb_ptax_venda', fetched_at: NOW }],
    },
    primaryKeys: { predictions: 'replicate_id', fx_rates: 'rate_date' },
    rpc: { consume_separation_token: () => true, refund_separation_token: () => null },
  })
})
afterEach(() => {
  vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); error.mockRestore(); warn.mockRestore()
})

describe('separate-audio com a MVSEP ligada', () => {
  it.each([[6, '63', 'bs-roformer-sw'], [4, '150', 'sc-former'], [2, '40', 'bs-roformer']] as const)('%i faixas: separa na MVSEP e grava dono, modelo e versão', async (stems, sepType, model) => {
    const res = await separate(stems)

    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ success: true, prediction: { id: ID, status: 'starting' }, model_name: model })
    expect((net.mock.calls[0][1].body as FormData).get('sep_type')).toBe(sepType)
    expect(db.tables.predictions).toEqual([{ replicate_id: ID, user_id: USER, model, version: `mvsep/${sepType}`, stem_count: stems, status: 'starting' }])
    expect(h.create).not.toHaveBeenCalled()
  })

  it('a MVSEP recebe um nome neutro: sem o código do usuário, sem o nome da música e sem as etiquetas do MP3', async () => {
    // O MP3 enviado com o título e o artista dentro (ID3v2), o som e o ID3v1 no fim.
    const tagBody = Array.from('TIT2Me Faz Viver TPE1Artista', (c) => c.charCodeAt(0))
    const sound = [0xff, 0xfb, 0x90, 0x44, 1, 2, 3, 4]
    const id3v1 = [...Array.from('TAG', (c) => c.charCodeAt(0)), ...new Array(125).fill(0x41)]
    const original = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, tagBody.length, ...tagBody, ...sound, ...id3v1])
    h.s3.mockImplementation(async (cmd: { kind: string }) => (cmd.kind === 'get'
      ? { Body: { transformToByteArray: async () => original }, ContentType: 'audio/mpeg' }
      : {}))
    await separate()

    const sent = (net.mock.calls[0][1].body as FormData).get('url') as string
    expect(sent).toMatch(/^https:\/\/r2\.exemplo\.com\/temp\/sep\/[0-9a-f]{32}\.mp3$/)
    expect(h.s3).toHaveBeenCalledTimes(2)
    expect(h.s3.mock.calls[0][0]).toMatchObject({ kind: 'get', input: { Bucket: 'balde', Key: `temp/${USER}/1766_1765_Me_Faz_Viver.mp3` } })
    const put = h.s3.mock.calls[1][0] as { kind: string; input: { Bucket: string; Key: string; ContentType: string; Body: Uint8Array } }
    expect(put).toMatchObject({ kind: 'put', input: { Bucket: 'balde', Key: sent.slice('https://r2.exemplo.com/'.length), ContentType: 'audio/mpeg' } })
    expect(Array.from(put.input.Body)).toEqual(sound)
  })

  it('MVSEP recusa (sem crédito, chave errada): segue no Replicate, conta uma vez e o log não mostra a chave', async () => {
    net.mockImplementation(async () => json({ success: false, data: { message: `sem crédito ${TOKEN}` } }, 400))
    const res = await separate()

    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ success: true, prediction: { id: 'pred_1', status: 'starting' }, model_name: 'htdemucs_6s' })
    expect(db.tables.predictions[0]).toMatchObject({ replicate_id: 'pred_1', model: 'htdemucs_6s' })
    expect(db.rpcCalls.map((c) => c.name)).toEqual(['consume_separation_token'])
    expect(logged()).toContain('MVSEP')
    expect(logged()).not.toContain(TOKEN)
    expect(logged()).not.toContain(USER)
  })

  it('etiqueta corrompida, maior que o arquivo: a cópia ficaria sem som, então vai pro Replicate', async () => {
    const broken = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f, 0xff, 0xfb, 0x90, 0x44])
    h.s3.mockImplementation(async (cmd: { kind: string }) => (cmd.kind === 'get' ? { Body: { transformToByteArray: async () => broken } } : {}))
    const res = await separate()

    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ prediction: { id: 'pred_1' } })
    expect(h.s3.mock.calls.map(([cmd]) => (cmd as { kind: string }).kind)).toEqual(['get'])
    expect(net).not.toHaveBeenCalled()
  })

  it('cópia neutra falhou: vai pro Replicate e o endereço original nunca chega na MVSEP', async () => {
    h.s3.mockRejectedValue(new Error('R2 fora'))
    const res = await separate()

    expect(res.body).toMatchObject({ prediction: { id: 'pred_1' } })
    expect(net).not.toHaveBeenCalled()
  })

  it('os dois motores fora: 502 e a separação volta pra cota', async () => {
    net.mockRejectedValue(new Error('rede'))
    h.create.mockRejectedValue(new Error('replicate fora'))
    const res = await separate()

    expect(res.statusCode).toBe(502)
    expect(db.rpcCalls.map((c) => c.name)).toEqual(['consume_separation_token', 'refund_separation_token'])
  })

  it('desligada, nem copia nem chama a MVSEP', async () => {
    vi.stubEnv('SEPARATION_ENGINE', '')
    await separate()
    expect(net).not.toHaveBeenCalled()
    expect(h.s3).not.toHaveBeenCalled()
    expect(h.create).toHaveBeenCalledTimes(1)
  })
})

describe('check-separation com trabalho da MVSEP', () => {
  beforeEach(() => { db.tables.predictions.push(job()) })

  it('pronta: devolve as 6 faixas e grava o custo em dólar e real', async () => {
    const res = await check()

    expect(res.statusCode).toBe(200)
    const { prediction } = res.body as { prediction: { status: string; output: Record<string, string> } }
    expect(prediction.status).toBe('succeeded')
    expect(Object.keys(prediction.output)).toEqual(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'])
    // 4 min e 14,8 s a US$ 0,015 por minuto; domingo usa a PTAX de sexta
    expect(db.tables.predictions[0]).toMatchObject({
      status: 'succeeded', hardware: 'mvsep-credito', usd_per_second: 0.00025, predict_seconds: 254.799, cost_usd: 0.0637, fx_date: '2026-12-18', cost_brl: 0.3617,
    })
    expect(h.get).not.toHaveBeenCalled()
  })

  it('funciona com o motor já desligado: quem estava no meio termina', async () => {
    vi.stubEnv('SEPARATION_ENGINE', '')
    vi.stubEnv('MVSEP_API_TOKEN', '')
    expect((await check()).body).toMatchObject({ prediction: { status: 'succeeded' } })
  })

  it('em andamento: responde processing e não grava custo', async () => {
    net.mockImplementation(async () => json({ success: true, status: 'distributing', data: {} }))
    expect((await check()).body).toMatchObject({ prediction: { id: ID, status: 'processing' } })
    expect(db.tables.predictions[0].cost_recorded_at).toBeNull()
  })

  it('trabalho de outra pessoa: 403 sem consultar a MVSEP', async () => {
    db.tables.predictions[0].user_id = OTHER
    expect((await check()).statusCode).toBe(403)
    expect(net).not.toHaveBeenCalled()
  })

  it('a MVSEP falhou uma consulta: o app segue esperando em vez de perder a separação', async () => {
    net.mockImplementation(async () => new Response('x', { status: 503 }))
    const res = await check()
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ prediction: { id: ID, status: 'processing' } })
  })

  it('continua fora depois de 20 minutos: 502, pra não esperar pra sempre', async () => {
    vi.setSystemTime(new Date('2026-12-20T15:20:01.000Z'))
    net.mockRejectedValue(new Error('rede'))
    expect((await check()).statusCode).toBe(502)
  })
})

describe('upload-stem-from-url com faixa da MVSEP', () => {
  beforeEach(() => { net.mockImplementation(async () => mp3()) })

  it('copia a faixa pro R2 sem seguir redirecionamento', async () => {
    const res = await copy(`${RESULT}vocals.mp3`)
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ url: `https://r2.exemplo.com/stems/${USER}/sep_1/vocals.mp3`, key: `stems/${USER}/sep_1/vocals.mp3` })
    expect(net.mock.calls[0][1]).toMatchObject({ redirect: 'error' })
    expect(h.s3.mock.calls[0][0]).toMatchObject({ kind: 'put', input: { Bucket: 'balde', ContentType: 'audio/mpeg' } })
  })

  it('recusa endereço da MVSEP fora da pasta de resultados', async () => {
    expect((await copy('https://de2.mvsep.com/storage/temp/ab/x.mp3')).statusCode).toBe(400)
    expect(net).not.toHaveBeenCalled()
  })

  it('sem a chave da MVSEP no servidor, o endereço dela nem é aceito', async () => {
    vi.stubEnv('MVSEP_API_TOKEN', '')
    expect((await copy(`${RESULT}vocals.mp3`)).statusCode).toBe(400)
    expect(net).not.toHaveBeenCalled()
  })

  it('o que veio não é áudio: 502 e nada vai pro R2', async () => {
    net.mockImplementation(async () => new Response('<!doctype html><html>manutenção</html>'))
    expect((await copy(`${RESULT}vocals.mp3`)).statusCode).toBe(502)
    expect(h.s3).not.toHaveBeenCalled()
  })

  it('faixa do Replicate segue como antes', async () => {
    expect((await copy('https://replicate.delivery/pbxt/abc/vocals.mp3')).statusCode).toBe(200)
    expect(net.mock.calls[0][1]).not.toHaveProperty('redirect')
  })
})
