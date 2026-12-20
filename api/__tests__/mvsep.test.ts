import { describe, expect, it, vi } from 'vitest'
import {
  MVSEP_MODELS, createMvsepSeparation, getMvsepPrediction, isMvsepId, isMvsepResultUrl, looksLikeAudio, mvsepJobAgeMs, separationEngine,
} from '../_lib/mvsep.js'

// Motor MVSEP. As respostas falsas seguem o formato real da API, conferido em
// 2026-12-20 nas separações públicas de demonstração (sem chave).

const HASH = '20261220050734-abf70ae1fd-s-0a1b2c3d4e5f.mp3'
const ID = `mvsep_${HASH}`
const BASE = 'https://de2.mvsep.com/storage/processed/ab/20261220050734-abf70ae1fd-s-0a1b2c3d4e5f_bs6stem_mt_0_'
const AUDIO = 'https://r2.exemplo.com/temp/sep/0a1b2c3d4e5f.mp3'

const file = (type: string, slug: string, bytes = 10_191_978) =>
  ({ type, url: `${BASE}${slug}.mp3`, size: '9.72 MB', bytes, image: null, download: `x_${slug}.mp3`, peaks: '[0,0.1]' })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const doneWith = (files: unknown[], extra: Record<string, unknown> = {}) =>
  json({ success: true, status: 'done', data: { hash: HASH, files, date: '2026-12-20 05:07:36', ...extra } })

describe('separationEngine: qual motor separa', () => {
  it('sem nada configurado continua no Replicate', () => {
    expect(separationEngine({})).toBe('replicate')
  })
  it('só liga a MVSEP com a opção e a chave juntas', () => {
    expect(separationEngine({ SEPARATION_ENGINE: 'mvsep' })).toBe('replicate')
    expect(separationEngine({ MVSEP_API_TOKEN: 'x' })).toBe('replicate')
    expect(separationEngine({ SEPARATION_ENGINE: ' MVSEP ', MVSEP_API_TOKEN: ' x ' })).toBe('mvsep')
  })
})

describe('createMvsepSeparation: pede a separação', () => {
  it.each([[6, '63'], [4, '150'], [2, '40']] as const)('%i faixas pede o modelo %s, por link, em MP3 e fora da página pública', async (stems, sepType) => {
    const fetchFn = vi.fn(async () => json({ success: true, data: { link: 'https://mvsep.com/api/separation/get?hash=x', hash: HASH } }))
    const out = await createMvsepSeparation({ token: 'segredo', audioUrl: AUDIO, stems, fetchFn })

    expect(out).toEqual({ id: ID, status: 'starting' })
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://mvsep.com/api/separation/create')
    expect(init.method).toBe('POST')
    expect(Object.fromEntries((init.body as FormData).entries())).toEqual({
      api_token: 'segredo', url: AUDIO, remote_type: 'direct', sep_type: sepType, output_format: '0', is_demo: '0',
    })
  })

  it('recusa da MVSEP vira erro com o motivo, sem a chave', async () => {
    const fetchFn = async () => json({ success: false, errors: ['invalid token'], data: { message: 'invalid token segredo' } }, 401)
    const err = await createMvsepSeparation({ token: 'segredo', audioUrl: AUDIO, stems: 6, fetchFn }).catch((e: Error) => e)
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toContain('401')
    expect((err as Error).message).not.toContain('segredo')
  })

  it('resposta 200 sem um código de trabalho válido também é erro', async () => {
    for (const hash of [undefined, '', '../../etc', 'abc'])
      await expect(createMvsepSeparation({ token: 't', audioUrl: AUDIO, stems: 6, fetchFn: async () => json({ success: true, data: { hash } }) })).rejects.toThrow()
  })
})

describe('getMvsepPrediction: devolve no mesmo formato do Replicate', () => {
  it('6 faixas prontas: as chaves que o app já usa, sem o instrumental, e a duração pelo tamanho do MP3', async () => {
    const files = [file('Bass', 'bass'), file('Drums', 'drums'), file('Other', 'other'), file('Vocals', 'vocals'), file('Guitar', 'guitar'), file('Piano', 'piano'), file('Instrum', 'instrum')]
    const fetchFn = vi.fn(async () => doneWith(files))
    const p = await getMvsepPrediction(ID, { fetchFn })

    expect(fetchFn.mock.calls[0]).toEqual([`https://mvsep.com/api/separation/get?hash=${HASH}`, expect.anything()])
    expect(p.status).toBe('succeeded')
    expect(p.output).toEqual({
      vocals: `${BASE}vocals.mp3`, drums: `${BASE}drums.mp3`, bass: `${BASE}bass.mp3`,
      guitar: `${BASE}guitar.mp3`, piano: `${BASE}piano.mp3`, other: `${BASE}other.mp3`,
    })
    expect(Object.keys(p.output!)).toEqual(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'])
    expect(p.metrics?.predict_time).toBeCloseTo(254.8, 1)
    expect(p.completed_at).toBe('2026-12-20T05:07:36.000Z')
  })

  it('4 faixas: ignora "Other predicted" e o instrumental', async () => {
    const files = [file('Vocals', 'vocals'), file('Bass', 'bass'), file('Drums', 'drums'), file('Other predicted', 'other-predicted'), file('Other', 'other'), file('Instrum', 'instrum')]
    const p = await getMvsepPrediction(ID, { fetchFn: async () => doneWith(files) })
    expect(p.output).toEqual({ vocals: `${BASE}vocals.mp3`, drums: `${BASE}drums.mp3`, bass: `${BASE}bass.mp3`, other: `${BASE}other.mp3` })
  })

  it('2 faixas: o resto vira no_vocals, como o app antigo espera', async () => {
    const p = await getMvsepPrediction(ID, { fetchFn: async () => doneWith([file('Vocals', 'vocals'), file('Other', 'other')]) })
    expect(p.output).toEqual({ vocals: `${BASE}vocals.mp3`, no_vocals: `${BASE}other.mp3` })
  })

  it.each(['waiting', 'processing', 'distributing', 'merging', 'estado-novo'])('%s ainda está em andamento', async (status) => {
    const p = await getMvsepPrediction(ID, { fetchFn: async () => json({ success: true, status, data: { message: 'x' } }) })
    expect(p).toMatchObject({ id: ID, status: 'processing', output: null })
  })

  it('failed e not_found terminam em falha; só o segundo avisa que sumiu', async () => {
    const failed = await getMvsepPrediction(ID, { fetchFn: async () => json({ success: true, status: 'failed', data: { message: 'x' } }) })
    expect(failed).toMatchObject({ status: 'failed', output: null, notFound: false })
    const gone = await getMvsepPrediction(ID, { fetchFn: async () => json({ success: false, status: 'not_found', data: { message: 'x' } }) })
    expect(gone).toMatchObject({ status: 'failed', notFound: true })
  })

  it('pronta mas faltando canal, ou com arquivo fora do armazenamento da MVSEP, conta como falha', async () => {
    const semVoz = await getMvsepPrediction(ID, { fetchFn: async () => doneWith([file('Drums', 'drums'), file('Bass', 'bass')]) })
    expect(semVoz.status).toBe('failed')
    const trocado = { ...file('Vocals', 'vocals'), url: 'https://evil.example/storage/processed/x.mp3' }
    const p = await getMvsepPrediction(ID, { fetchFn: async () => doneWith([trocado, file('Drums', 'drums'), file('Bass', 'bass'), file('Other', 'other')]) })
    expect(p.status).toBe('failed')
  })

  it('erro de rede ou 5xx lança, pra quem chama decidir', async () => {
    await expect(getMvsepPrediction(ID, { fetchFn: async () => new Response('x', { status: 503 }) })).rejects.toThrow('503')
    await expect(getMvsepPrediction(ID, { fetchFn: async () => { throw new Error('rede') } })).rejects.toThrow('rede')
  })
})

describe('segurança dos ids e dos endereços', () => {
  it('isMvsepId aceita só o formato da MVSEP com o prefixo', () => {
    expect(isMvsepId(ID)).toBe(true)
    for (const bad of [HASH, 'mvsep_', 'mvsep_../x', `mvsep_${HASH}?a=1`, `mvsep_${HASH}/x`, 'mvsep_abc', 'abcdefghijklmnopqrstuvwxyz'])
      expect(isMvsepId(bad)).toBe(false)
  })
  it('isMvsepResultUrl aceita só https, host da MVSEP e a pasta de resultados', () => {
    for (const ok of [`${BASE}bass.mp3`, 'https://mvsep.com/storage/processed/a/b.mp3', 'https://sg.mvsep.com/storage/processed/a/b.mp3'])
      expect(isMvsepResultUrl(ok)).toBe(true)
    for (const bad of [
      'http://de2.mvsep.com/storage/processed/a/b.mp3', 'https://de2.mvsep.com/storage/temp/a/b.mp3', 'https://de2.mvsep.com/storage/processed/../../user-api',
      'https://mvsep.com.evil.com/storage/processed/a.mp3', 'https://evilmvsep.com/storage/processed/a.mp3', 'https://a@de2.mvsep.com/storage/processed/a.mp3',
      'https://de2.mvsep.com:8443/storage/processed/a.mp3', 'nada',
    ]) expect(isMvsepResultUrl(bad)).toBe(false)
  })
  it('looksLikeAudio reconhece MP3, WAV e FLAC e recusa página', () => {
    const b = (...n: number[]) => new Uint8Array([...n, ...new Array(16).fill(0)])
    expect(looksLikeAudio(b(0x49, 0x44, 0x33))).toBe(true)
    expect(looksLikeAudio(b(0xff, 0xfb))).toBe(true)
    expect(looksLikeAudio(new TextEncoder().encode('RIFF....WAVEfmt '))).toBe(true)
    expect(looksLikeAudio(new TextEncoder().encode('fLaC............'))).toBe(true)
    expect(looksLikeAudio(new TextEncoder().encode('<!doctype html><html>'))).toBe(false)
    expect(looksLikeAudio(new Uint8Array())).toBe(false)
  })
  it('mvsepJobAgeMs lê a idade do trabalho no próprio código', () => {
    expect(mvsepJobAgeMs(ID, new Date('2026-12-20T05:17:34Z'))).toBe(10 * 60_000)
    expect(mvsepJobAgeMs('mvsep_x', new Date())).toBe(Infinity)
  })
  it('cada quantidade de faixas tem modelo e versão próprios', () => {
    expect(new Set(Object.values(MVSEP_MODELS).map((m) => m.version)).size).toBe(3)
  })
})
