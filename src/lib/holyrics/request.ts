// Pedido ao API Server do Holyrics (desenho 2026-11-28). Roda no processo principal do Electron,
// chamado pelo canal 'holyrics-call': a página nunca fala direto com o Holyrics. Só aceita
// endereço da rede local, só as ações que a integração usa, e nada espera mais que o prazo.
// O código de acesso vai só na URL do pedido: nunca no resultado, no detalhe nem em log.
// Puro (sem React e sem Electron): o fetch chega por parâmetro, pros testes e pro main.

export const HOLYRICS_ACTIONS = [
  'GetTokenInfo', 'CheckPermissions', 'SearchLyrics', 'ShowLyrics', 'GetCurrentPresentation',
  'ActionGoToIndex', 'ActionGoToSlideDescription', 'GetSlideDescriptions',
] as const
export type HolyricsAction = typeof HOLYRICS_ACTIONS[number]

export type HolyricsError = 'endereco' | 'acao' | 'sem-resposta' | 'codigo' | 'resposta'

/**
 * Resultado de um pedido. Na falha, `detail` é um texto curto pra console (sem o código);
 * `unauthorized` são as ações sem permissão (do "unauthorized action" de uma ação, ou do
 * `error.unauthorized_actions` do CheckPermissions) e `requestStatus` é o `error.request_status`
 * do CheckPermissions ("pending" quando o Holyrics abriu o pedido pro operador aprovar).
 */
export type HolyricsResult =
  | { ok: true; data: unknown }
  | { ok: false; error: HolyricsError; detail?: string; unauthorized?: string[]; requestStatus?: string }

export const HOLYRICS_TIMEOUT_MS = 1500

const isAction = (a: unknown): a is HolyricsAction => typeof a === 'string' && (HOLYRICS_ACTIONS as readonly string[]).includes(a)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// Octeto decimal de 0 a 255, sem zero à esquerda (o "010" seria lido como octal pelo parser de URL).
const OCTET = /^(0|[1-9]\d{0,2})$/

function localIpv4(host: string): string | null {
  const parts = host.split('.')
  if (parts.length !== 4 || !parts.every((p) => OCTET.test(p))) return null
  const [a, b, c, d] = parts.map(Number)
  if ([a, b, c, d].some((n) => n > 255)) return null
  const local = a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
  return local ? `${a}.${b}.${c}.${d}` : null
}

/**
 * Endereço do Holyrics como "host:porta": só rede local (127.0.0.0/8, localhost, 10.0.0.0/8,
 * 192.168.0.0/16, 172.16.0.0/12) e porta de 1 a 65535. Aceita o "http://" e a barra do fim de
 * quem cola o endereço; qualquer outra coisa (caminho, usuário, https, IPv6, nome) dá nulo.
 */
export function parseHolyricsAddress(raw: string): { host: string; port: number } | null {
  if (typeof raw !== 'string') return null
  let s = raw.trim()
  if (/^http:\/\//i.test(s)) s = s.slice(7)
  if (s.endsWith('/')) s = s.slice(0, -1)
  const m = /^([^:/@\s]+):(\d{1,5})$/.exec(s)
  if (!m) return null
  const port = Number(m[2])
  if (port < 1 || port > 65535) return null
  const host = m[1].toLowerCase() === 'localhost' ? 'localhost' : localIpv4(m[1])
  return host ? { host, port } : null
}

/** Tira o código de acesso (cru e codificado) de qualquer texto que vá pro resultado. */
function redact(text: string, token: string): string {
  let encoded = ''
  try { encoded = encodeURIComponent(token) } catch { /* código que não dá pra codificar: tira só o cru */ }
  let out = text
  for (const t of new Set([token, encoded])) {
    if (t) out = out.split(t).join('***')
  }
  return out.slice(0, 200)
}

const actionList = (s: string) => s.split(',').map((a) => a.trim()).filter(Boolean)

/** Corpo com status "error": o erro do Holyrics, em texto ou em objeto, seja qual for o HTTP. */
function bodyError(err: unknown, action: HolyricsAction, token: string): HolyricsResult {
  if (typeof err === 'string') {
    if (/token/i.test(err)) return { ok: false, error: 'codigo' }
    if (/unauthorized/i.test(err)) return { ok: false, error: 'resposta', detail: redact(err, token), unauthorized: [action] }
    return { ok: false, error: 'resposta', detail: redact(err, token) }
  }
  if (isRecord(err)) {
    const out: HolyricsResult = { ok: false, error: 'resposta', detail: redact(JSON.stringify(err), token) }
    if (typeof err.unauthorized_actions === 'string') out.unauthorized = actionList(err.unauthorized_actions)
    if (typeof err.request_status === 'string') out.requestStatus = err.request_status
    return out
  }
  return { ok: false, error: 'resposta', detail: 'erro sem texto' }
}

function readBody(status: number, ok2xx: boolean, text: string, action: HolyricsAction, token: string): HolyricsResult {
  let body: unknown
  let parsed = true
  try { body = JSON.parse(text) } catch { parsed = false }
  if (parsed && isRecord(body) && body.status === 'error') return bodyError(body.error, action, token)
  if (!ok2xx) return { ok: false, error: 'sem-resposta', detail: `HTTP ${status}` }
  if (!parsed) return { ok: false, error: 'resposta', detail: 'JSON inválido' }
  if (isRecord(body) && body.status === 'ok') return { ok: true, data: body.data }
  return { ok: false, error: 'resposta', detail: 'resposta sem status' }
}

/** Erro de rede sem a mensagem (ela pode trazer a URL, e a URL traz o código): só o código do erro. */
function networkDetail(e: unknown): string {
  const code = isRecord(e) && isRecord(e.cause) && typeof e.cause.code === 'string' ? e.cause.code : null
  return code && /^[A-Z_]+$/.test(code) ? `rede ${code}` : 'rede'
}

/**
 * Um pedido ao Holyrics: `POST http://host:porta/api/<ação>?token=<código>` com JSON (corpo
 * padrão `{}`), abortado no prazo. Corpo com status "ok" dá `ok` com o `data`; com status
 * "error" dá o erro do corpo seja qual for o HTTP ("invalid token" ou parecido = `codigo`, outro
 * = `resposta`); rede, prazo ou HTTP sem corpo JSON dão `sem-resposta`; HTTP 2xx com JSON
 * inválido dá `resposta`. Nunca lança.
 */
export async function callHolyrics(i: {
  address: string; token: string; action: string; body?: unknown; fetchImpl?: typeof fetch; timeoutMs?: number
}): Promise<HolyricsResult> {
  const addr = parseHolyricsAddress(i.address)
  if (!addr) return { ok: false, error: 'endereco' }
  const action = i.action
  if (!isAction(action)) return { ok: false, error: 'acao' }
  const token = typeof i.token === 'string' ? i.token : ''
  let payload: string
  try { payload = JSON.stringify(i.body ?? {}) } catch { return { ok: false, error: 'acao', detail: 'corpo inválido' } }
  const fetchImpl = i.fetchImpl ?? fetch
  // Código com um pedaço de caractere solto não vira URL (o encodeURIComponent lança): é código recusado (revisão, achado 11).
  let url: string
  try {
    url = `http://${addr.host}:${addr.port}/api/${action}?token=${encodeURIComponent(token)}`
  } catch {
    return { ok: false, error: 'codigo', detail: 'código que não vira URL' }
  }
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<HolyricsResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve({ ok: false, error: 'sem-resposta', detail: 'prazo' })
    }, i.timeoutMs ?? HOLYRICS_TIMEOUT_MS)
  })
  const work = (async (): Promise<HolyricsResult> => {
    try {
      const res = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: controller.signal })
      const text = await res.text()
      return readBody(res.status, res.ok, text, action, token)
    } catch (e) {
      return { ok: false, error: 'sem-resposta', detail: networkDetail(e) }
    }
  })()
  try {
    return await Promise.race([work, deadline])
  } finally {
    clearTimeout(timer)
  }
}
