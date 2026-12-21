// Motor de separação MVSEP (https://mvsep.com/full_api), alternativa ao Replicate.
//
// O app e os endpoints falam um formato só, o do Replicate (id, status, output por
// faixa, metrics). Este módulo traduz a MVSEP pra ele, então o app instalado em
// qualquer versão funciona sem mudança. Formato da resposta conferido em 2026-12-20
// nas separações públicas de demonstração.
//
// Nasce desligado: só vale com SEPARATION_ENGINE=mvsep e MVSEP_API_TOKEN juntos.

export type SeparationStems = 2 | 4 | 6
export type SeparationEngine = 'replicate' | 'mvsep'

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

const API = 'https://mvsep.com/api/separation'
const ID_PREFIX = 'mvsep_'
// Código da separação: data e hora em UTC, 10 letras aleatórias e o nome do arquivo.
const HASH_RE = /^\d{14}-[a-z0-9]{10}-[a-z0-9._-]{1,200}$/i
// Áudio mandado por link: a MVSEP devolve antes um código curto, do download (get-remote),
// e só quando ele termina existe o código da separação. O curto não diz quando começou,
// então a hora vai no nosso id: mvsep_r<segundos>_<código>.
const REMOTE_HASH_RE = /^[A-Za-z0-9]{8,64}$/
const REMOTE_ID_RE = /^mvsep_r(\d{10})_([A-Za-z0-9]{8,64})$/
const CREATE_TIMEOUT_MS = 20_000
const GET_TIMEOUT_MS = 10_000
const MP3_BITS_PER_SECOND = 320_000

// Modelos conferidos no catálogo da MVSEP em 2026-12-20: os três custam 1 crédito por
// minuto, estão na API e não têm aviso de uso só não comercial.
//   6 faixas: BS Roformer SW. 4 faixas: SC-Former, da própria MVSEP.
//   2 faixas: BS Roformer (voz e instrumental), pros planos pagos e pro app antigo.
export const MVSEP_MODELS: Record<SeparationStems, { sepType: number; model: string; version: string }> = {
  6: { sepType: 63, model: 'bs-roformer-sw', version: 'mvsep/63' },
  4: { sepType: 150, model: 'sc-former', version: 'mvsep/150' },
  2: { sepType: 40, model: 'bs-roformer', version: 'mvsep/40' },
}

export type MvsepPrediction = {
  id: string
  status: 'processing' | 'succeeded' | 'failed'
  output: Record<string, string> | null
  metrics: { predict_time: number } | null
  completed_at: string | null
  /** O trabalho não existe (mais) na MVSEP: ela apaga os resultados em poucos dias. */
  notFound: boolean
}

export function separationEngine(env: Record<string, string | undefined> = process.env): SeparationEngine {
  return env.SEPARATION_ENGINE?.trim().toLowerCase() === 'mvsep' && mvsepToken(env) ? 'mvsep' : 'replicate'
}

export function mvsepToken(env: Record<string, string | undefined> = process.env): string | null {
  return env.MVSEP_API_TOKEN?.trim() || null
}

const isHash = (hash: unknown): hash is string => typeof hash === 'string' && HASH_RE.test(hash) && !hash.includes('..')

export function isMvsepId(id: string): boolean {
  return REMOTE_ID_RE.test(id) || (id.startsWith(ID_PREFIX) && isHash(id.slice(ID_PREFIX.length)))
}

/** Quanto tempo faz que o trabalho começou, lido do próprio código. */
export function mvsepJobAgeMs(id: string, now: Date): number {
  const remote = REMOTE_ID_RE.exec(id)
  if (remote) return now.getTime() - Number(remote[1]) * 1000
  const m = /^mvsep_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})-/.exec(id)
  if (!m) return Infinity
  const [, y, mo, d, h, mi, s] = m.map(Number)
  return now.getTime() - Date.UTC(y, mo - 1, d, h, mi, s)
}

// Endereço de resultado: https, host da MVSEP e a pasta de arquivos prontos. Sem
// usuário, senha ou porta no endereço. O URL já resolve os "..", então o caminho
// conferido é o que o fetch vai pedir.
export function isMvsepResultUrl(raw: string): boolean {
  let url: URL
  try { url = new URL(raw) } catch { return false }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false
  if (url.hostname !== 'mvsep.com' && !url.hostname.endsWith('.mvsep.com')) return false
  return url.pathname.startsWith('/storage/processed/')
}

/** Começo de MP3 (com ou sem ID3), WAV ou FLAC. Uma página de erro não passa. */
export function looksLikeAudio(bytes: Uint8Array): boolean {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (text(0, 3) === 'ID3' || text(0, 4) === 'fLaC') return true
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return true
  return bytes.length > 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0
}

export async function createMvsepSeparation(i: {
  token: string; audioUrl: string; stems: SeparationStems; fetchFn?: FetchFn; now?: Date
}): Promise<{ id: string; status: 'starting' }> {
  const body = new FormData()
  body.set('api_token', i.token)
  body.set('url', i.audioUrl)
  body.set('remote_type', 'direct')
  body.set('sep_type', String(MVSEP_MODELS[i.stems].sepType))
  body.set('output_format', '0') // MP3 de 320 kbps, como o motor atual
  body.set('is_demo', '0')       // nunca publica a música na página de demonstração

  const res = await (i.fetchFn ?? fetch)(`${API}/create`, { method: 'POST', body, signal: AbortSignal.timeout(CREATE_TIMEOUT_MS) })
  const answer = await res.json().catch(() => null) as { data?: JobAnswer['data'] & { message?: unknown } } | null
  // O que vale é o código: a resposta de sucesso nem sempre traz success igual a true.
  const codes = res.ok ? [answer?.data?.hash, hashInLink(answer?.data?.link)] : []
  const ready = codes.find(isHash)
  if (ready) return { id: `${ID_PREFIX}${ready}`, status: 'starting' }
  const remote = codes.find((c): c is string => typeof c === 'string' && REMOTE_HASH_RE.test(c))
  if (remote) return { id: `${ID_PREFIX}r${Math.floor((i.now ?? new Date()).getTime() / 1000)}_${remote}`, status: 'starting' }

  const why = typeof answer?.data?.message === 'string' ? answer.data.message.replaceAll(i.token, '***').slice(0, 160) : 'sem motivo'
  throw new Error(`MVSEP não deu o código do trabalho (status ${res.status}): ${why}. Formato: ${JSON.stringify(shapeOf(answer)).slice(0, 300)}`)
}

/** O formato de uma resposta (nomes dos campos e tipos), sem nenhum valor: pode ir pro log. */
function shapeOf(value: unknown): unknown {
  if (Array.isArray(value)) return `array(${value.length})`
  if (typeof value === 'string') return `string(${value.length})`
  if (value === null || typeof value !== 'object') return value === null ? 'null' : typeof value
  return Object.fromEntries(Object.entries(value).slice(0, 20).map(([k, v]) => [k, shapeOf(v)]))
}

type MvsepFile = { type?: unknown; url?: unknown; bytes?: unknown }

// Em 4 e 6 faixas, "Other predicted" e "Instrum" vêm a mais e ficam de fora.
const FULL_KEYS: [string, string][] = [
  ['vocals', 'Vocals'], ['drums', 'Drums'], ['bass', 'Bass'], ['guitar', 'Guitar'], ['piano', 'Piano'], ['other', 'Other'],
]

// O nome do instrumental na separação em 2 muda com o modelo de voz da MVSEP. Em 40 demonstrações
// públicas (2026-12-21): "Other" no 81, que é o padrão e o que pedimos, "Instrum" no 171 e
// "Instrumental" no 172. Aceitar os três evita que uma troca do padrão deles derrube as 2 faixas.
const TWO_STEM_REST = ['Other', 'Instrum', 'Instrumental']

function outputFrom(files: MvsepFile[]): Record<string, string> | null {
  const byType = new Map<string, string>()
  for (const f of files) {
    if (typeof f.type !== 'string' || typeof f.url !== 'string') continue
    if (!isMvsepResultUrl(f.url)) return null
    byType.set(f.type, f.url)
  }
  const vocals = byType.get('Vocals')
  if (!vocals) return null
  // Só voz e resto: é a separação em 2, e o resto é o instrumental.
  if (!byType.has('Drums') && !byType.has('Bass')) {
    const rest = TWO_STEM_REST.map((type) => byType.get(type)).find((url) => url !== undefined)
    return rest ? { vocals, no_vocals: rest } : null
  }
  // Em 4 e 6 o "Other" é uma faixa de verdade: o instrumental (com bateria e baixo) nunca entra no lugar dele.
  if (!byType.has('Drums') || !byType.has('Bass') || !byType.has('Other')) return null
  return Object.fromEntries(FULL_KEYS.flatMap(([key, type]) => (byType.has(type) ? [[key, byType.get(type)!]] : [])))
}

// A MVSEP não informa a duração. Os MP3 saem em 320 kbps fixos, então ela sai do tamanho.
function audioSeconds(files: MvsepFile[]): number | null {
  const bytes = files.find((f) => typeof f.url === 'string' && f.url.endsWith('.mp3') && typeof f.bytes === 'number')?.bytes
  return typeof bytes === 'number' && bytes > 0 ? (bytes * 8) / MP3_BITS_PER_SECOND : null
}

// "2026-12-20 05:07:36", em UTC.
function utcIso(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const t = Date.parse(`${raw.trim().replace(' ', 'T')}Z`)
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}

type JobAnswer = { status?: unknown; data?: { files?: unknown; date?: unknown; hash?: unknown; link?: unknown } }

// O código vem no campo hash; se faltar, está no endereço de consulta.
function hashInLink(link: unknown): string | null {
  try { return typeof link === 'string' ? new URL(link).searchParams.get('hash') : null } catch { return null }
}

function separationHash(data: JobAnswer['data']): string {
  const hash = isHash(data?.hash) ? data.hash : hashInLink(data?.link)
  if (!isHash(hash)) throw new Error('MVSEP baixou o áudio, mas o código da separação veio fora do formato')
  return hash
}

export async function getMvsepPrediction(id: string, opts: { fetchFn?: FetchFn; timeoutMs?: number } = {}): Promise<MvsepPrediction> {
  const signal = AbortSignal.timeout(opts.timeoutMs ?? GET_TIMEOUT_MS)
  const ask = async (path: 'get' | 'get-remote', hash: string): Promise<JobAnswer> => {
    const res = await (opts.fetchFn ?? fetch)(`${API}/${path}?hash=${encodeURIComponent(hash)}`, { signal })
    if (!res.ok) throw new Error(`MVSEP respondeu ${res.status} na consulta (${path})`)
    return await res.json() as JobAnswer
  }
  const base: MvsepPrediction = { id, status: 'processing', output: null, metrics: null, completed_at: null, notFound: false }
  const ended = (status: unknown): MvsepPrediction | null =>
    status === 'failed' || status === 'not_found' ? { ...base, status: 'failed', notFound: status === 'not_found' }
      : status !== 'done' ? base : null

  let hash = id.slice(ID_PREFIX.length)
  const remote = REMOTE_ID_RE.exec(id)
  if (remote) {
    const download = await ask('get-remote', remote[2])
    const stop = ended(download.status)
    if (stop) return stop
    hash = separationHash(download.data)
  }

  const body = await ask('get', hash)
  const stop = ended(body.status)
  if (stop) return stop

  const files = Array.isArray(body.data?.files) ? body.data.files as MvsepFile[] : []
  const output = outputFrom(files)
  const seconds = audioSeconds(files)
  return {
    ...base,
    status: output ? 'succeeded' : 'failed',
    output,
    metrics: seconds == null ? null : { predict_time: seconds },
    completed_at: utcIso(body.data?.date),
  }
}
