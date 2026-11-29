// O pedido ao Holyrics (Task 1): só rede local, só as ações da integração, prazo de 1,5 s e o
// código de acesso nunca no resultado. As respostas falsas copiam as medidas no Holyrics 2.30
// deste Mac (2026-11-28): código errado dá HTTP 401 com {"status": "error", "error": "invalid token"};
// ação sem permissão dá 401 com "unauthorized action"; o CheckPermissions dá o erro num objeto.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { callHolyrics, HOLYRICS_TIMEOUT_MS, parseHolyricsAddress } from './request'

const TOKEN = 'segredo-123'

const resposta = (status: number, body: string) => async () => new Response(body, { status })
const json = (status: number, body: unknown) => resposta(status, JSON.stringify(body))

function chama(fetchImpl: () => Promise<Response>, action = 'GetTokenInfo', body?: unknown) {
  const spy = vi.fn(fetchImpl)
  const out = callHolyrics({ address: '127.0.0.1:8091', token: TOKEN, action, body, fetchImpl: spy as unknown as typeof fetch })
  return { spy, out }
}

afterEach(() => { vi.useRealTimers() })

describe('parseHolyricsAddress', () => {
  it.each([
    ['localhost:8091', 'localhost', 8091],
    ['LOCALHOST:8091', 'localhost', 8091],
    ['127.0.0.1:8091', '127.0.0.1', 8091],
    ['127.10.20.30:1', '127.10.20.30', 1],
    ['192.168.0.10:8091', '192.168.0.10', 8091],
    ['10.0.0.5:65535', '10.0.0.5', 65535],
    ['172.16.0.1:8091', '172.16.0.1', 8091],
    ['172.31.255.254:8091', '172.31.255.254', 8091],
    ['  192.168.1.20:8091  ', '192.168.1.20', 8091],
    ['http://192.168.1.20:8091', '192.168.1.20', 8091],
    ['http://192.168.1.20:8091/', '192.168.1.20', 8091],
  ])('aceita %s', (raw, host, port) => {
    expect(parseHolyricsAddress(raw)).toEqual({ host, port })
  })

  it.each([
    ['8.8.8.8:80'],
    ['200.150.10.1:8091'],
    ['172.15.0.1:8091'],
    ['172.32.0.1:8091'],
    ['192.169.0.1:8091'],
    ['127.0.0.1'],
    ['127.0.0.1:'],
    ['127.0.0.1:0'],
    ['127.0.0.1:70000'],
    ['127.0.0.1:80a'],
    ['127.0.0.1:-1'],
    ['256.0.0.1:8091'],
    ['010.0.0.1:8091'],
    ['127.0.0.1:8091/api/GetSongs'],
    ['usuario@127.0.0.1:8091'],
    ['https://127.0.0.1:8091'],
    ['[::1]:8091'],
    ['exemplo.com:8091'],
    ['texto qualquer'],
    [''],
  ])('recusa %s', (raw) => {
    expect(parseHolyricsAddress(raw)).toBeNull()
  })
})

describe('callHolyrics', () => {
  it('endereço fora da rede local dá endereco, sem chamar o fetch', async () => {
    const spy = vi.fn(json(200, { status: 'ok' }))
    const r = await callHolyrics({ address: '8.8.8.8:80', token: TOKEN, action: 'GetTokenInfo', fetchImpl: spy as unknown as typeof fetch })
    expect(r).toEqual({ ok: false, error: 'endereco' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('ação fora da lista dá acao, sem chamar o fetch', async () => {
    const { spy, out } = chama(json(200, { status: 'ok' }), 'CloseCurrentPresentation')
    expect(await out).toEqual({ ok: false, error: 'acao' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('manda POST na URL da ação com o código codificado, JSON e o corpo', async () => {
    const spy = vi.fn(json(200, { status: 'ok', data: [] }))
    await callHolyrics({ address: '192.168.0.10:8091', token: 'a b&c', action: 'SearchLyrics', body: { text: 'Ele é Deus' }, fetchImpl: spy as unknown as typeof fetch })
    expect(spy).toHaveBeenCalledTimes(1)
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('http://192.168.0.10:8091/api/SearchLyrics?token=a%20b%26c')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(init.body).toBe('{"text":"Ele é Deus"}')
  })

  it('sem corpo manda {}', async () => {
    const { spy, out } = chama(json(200, { status: 'ok' }))
    await out
    expect((spy.mock.calls[0] as unknown as [string, RequestInit])[1].body).toBe('{}')
  })

  it('status ok devolve ok com o data', async () => {
    const data = [{ id: '1795882792409', title: 'Ele é Deus' }]
    expect(await chama(json(200, { status: 'ok', data }), 'SearchLyrics').out).toEqual({ ok: true, data })
  })

  it('status ok sem data (método sem retorno) também é ok', async () => {
    const r = await chama(json(200, { status: 'ok' }), 'ShowLyrics').out
    expect(r.ok).toBe(true)
  })

  it('HTTP 401 com "invalid token" no corpo dá codigo (medido no Holyrics 2.30)', async () => {
    expect(await chama(resposta(401, '{"status": "error", "error": "invalid token"}')).out).toEqual({ ok: false, error: 'codigo' })
  })

  it('HTTP 200 com erro de token no corpo também dá codigo', async () => {
    expect(await chama(json(200, { status: 'error', error: 'Token expired' })).out).toEqual({ ok: false, error: 'codigo' })
  })

  it('ação sem permissão ("unauthorized action", HTTP 401) dá resposta com a ação que faltou', async () => {
    const r = await chama(resposta(401, '{"status": "error", "error": "unauthorized action"}'), 'SearchLyrics').out
    expect(r).toEqual({ ok: false, error: 'resposta', detail: 'unauthorized action', unauthorized: ['SearchLyrics'] })
  })

  it('erro em objeto do CheckPermissions dá resposta com as ações que faltam e o pedido', async () => {
    const r = await chama(
      resposta(401, '{"status": "error", "error": {"unauthorized_actions":"SearchLyrics,ShowLyrics","request_status":"pending"}}'),
      'CheckPermissions', { actions: 'SearchLyrics,ShowLyrics' },
    ).out
    expect(r).toMatchObject({ ok: false, error: 'resposta', unauthorized: ['SearchLyrics', 'ShowLyrics'], requestStatus: 'pending' })
  })

  it('outro erro em texto dá resposta com o detalhe', async () => {
    const r = await chama(json(200, { status: 'error', error: 'For input string: "x"' }), 'ShowLyrics').out
    expect(r).toEqual({ ok: false, error: 'resposta', detail: 'For input string: "x"' })
  })

  it('HTTP sem corpo JSON dá sem-resposta', async () => {
    expect((await chama(resposta(404, '')).out)).toMatchObject({ ok: false, error: 'sem-resposta' })
    expect((await chama(resposta(500, '<html>erro</html>')).out)).toMatchObject({ ok: false, error: 'sem-resposta' })
  })

  it('erro de rede dá sem-resposta', async () => {
    const r = await chama(async () => { throw new TypeError('fetch failed') }).out
    expect(r).toMatchObject({ ok: false, error: 'sem-resposta' })
  })

  it('JSON inválido com HTTP 200 dá resposta', async () => {
    expect(await chama(resposta(200, '{nao e json')).out).toMatchObject({ ok: false, error: 'resposta' })
  })

  it('JSON sem status conhecido dá resposta', async () => {
    expect(await chama(json(200, { qualquer: 1 })).out).toMatchObject({ ok: false, error: 'resposta' })
  })

  it('fetch que nunca responde dá sem-resposta em 1500 ms e aborta o pedido', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const spy = vi.fn((_url: string, init: RequestInit) => { signal = init.signal ?? undefined; return new Promise<Response>(() => {}) })
    let settled: unknown = null
    const out = callHolyrics({ address: '127.0.0.1:8091', token: TOKEN, action: 'GetTokenInfo', fetchImpl: spy as unknown as typeof fetch })
    void out.then((r) => { settled = r })
    expect(HOLYRICS_TIMEOUT_MS).toBe(1500)
    await vi.advanceTimersByTimeAsync(1499)
    expect(settled).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toMatchObject({ ok: false, error: 'sem-resposta' })
    expect(signal?.aborted).toBe(true)
  })

  it('corpo que nunca termina de chegar também cai no prazo', async () => {
    vi.useFakeTimers()
    const travado = async () => ({ ok: true, status: 200, text: () => new Promise<string>(() => {}) }) as unknown as Response
    let settled: unknown = null
    void chama(travado).out.then((r) => { settled = r })
    await vi.advanceTimersByTimeAsync(1500)
    expect(settled).toMatchObject({ ok: false, error: 'sem-resposta' })
  })

  // Revisão, achado 11: código com um pedaço de caractere solto fazia o encodeURIComponent lançar no main.
  it('código que não dá pra codificar não lança: dá codigo, sem chamar o fetch', async () => {
    const spy = vi.fn(json(200, { status: 'ok' }))
    const r = await callHolyrics({ address: '127.0.0.1:8091', token: 'abc\uD800', action: 'GetTokenInfo', fetchImpl: spy as unknown as typeof fetch })
    expect(r).toMatchObject({ ok: false, error: 'codigo' })
    expect(spy).not.toHaveBeenCalled()
  })

  it('o código nunca aparece no resultado, nem quando o erro ou a resposta repetem ele', async () => {
    const casos: Array<() => Promise<Response>> = [
      async () => { throw new TypeError(`Failed to fetch http://127.0.0.1:8091/api/GetTokenInfo?token=${TOKEN}`) },
      json(200, { status: 'error', error: `token ${TOKEN} expired` }),
      json(200, { status: 'error', error: `bad request ${TOKEN}` }),
      json(401, { status: 'error', error: { unauthorized_actions: 'ShowLyrics', request_status: 'pending', eco: TOKEN } }),
      resposta(200, `nao e json ${TOKEN}`),
    ]
    for (const f of casos) {
      const r = await chama(f).out
      expect(r.ok).toBe(false)
      expect(JSON.stringify(r)).not.toContain(TOKEN)
    }
  })
})
