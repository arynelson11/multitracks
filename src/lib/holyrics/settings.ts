// Configurações da integração com o Holyrics (desenho 2026-11-28) e o estado que as Configurações
// mostram. Ficam só neste computador, numa chave própria do localStorage (`ps-holyrics`), fora das
// configurações do app: o código de acesso nunca vai pra nuvem nem pra log. Sem React: quem
// precisa acompanhar usa o subscribe (o App liga o gancho, a seção mostra o estado).
import type { HolyricsAction, HolyricsResult } from './request'

export interface HolyricsSettings { enabled: boolean; address: string; token: string }

export const HOLYRICS_SETTINGS_KEY = 'ps-holyrics'
export const DEFAULT_HOLYRICS_SETTINGS: Readonly<HolyricsSettings> = { enabled: false, address: '127.0.0.1:8091', token: '' }

/** Ações que a integração usa (o que o CheckPermissions confere e o código de acesso precisa ter). */
export const HOLYRICS_NEEDED_ACTIONS: readonly HolyricsAction[] = [
  'SearchLyrics', 'ShowLyrics', 'GetCurrentPresentation', 'ActionGoToIndex', 'ActionGoToSlideDescription', 'GetSlideDescriptions',
]

export const HOLYRICS_TEXTS = {
  connected: 'Conectado ao Holyrics.',
  noAnswer: 'O Holyrics não respondeu nesse endereço. Confira se ele está aberto e com o API Server ligado.',
  badCode: 'O código de acesso não foi aceito.',
  missing: (actions: readonly string[]) => `Falta permissão no código de acesso: ${actions.join(', ')}.`,
  pending: 'O Holyrics abriu um pedido pra liberar: aprove lá.',
  webOnly: 'A integração com o Holyrics funciona no app de computador.',
  /** Só nas Configurações: o Holyrics respondeu, mas sem letra de título igual (revisão, achado 7). */
  notFound: (title: string) => `Conectado, mas não achei no Holyrics uma letra com o nome \u201c${title}\u201d.`,
} as const

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function sanitize(v: unknown): HolyricsSettings {
  const r = isRecord(v) ? v : {}
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_HOLYRICS_SETTINGS.enabled,
    address: typeof r.address === 'string' ? r.address : DEFAULT_HOLYRICS_SETTINGS.address,
    token: typeof r.token === 'string' ? r.token : DEFAULT_HOLYRICS_SETTINGS.token,
  }
}

// O valor desta sessão: o que se grava vale na hora, mesmo com o localStorage bloqueado.
let current: HolyricsSettings | null = null
const settingsListeners = new Set<() => void>()

/** As configurações deste computador (o padrão sem nada gravado ou com o localStorage bloqueado). */
export function readHolyricsSettings(): HolyricsSettings {
  if (current) return current
  try {
    const raw = localStorage.getItem(HOLYRICS_SETTINGS_KEY)
    current = sanitize(raw ? JSON.parse(raw) : null)
  } catch {
    current = sanitize(null)
  }
  return current
}

/** Grava na chave própria e avisa quem acompanha; com o localStorage bloqueado, fica só nesta sessão. */
export function writeHolyricsSettings(s: HolyricsSettings): void {
  current = sanitize(s)
  try {
    localStorage.setItem(HOLYRICS_SETTINGS_KEY, JSON.stringify(current))
  } catch {
    // localStorage bloqueado: vale até fechar o app.
  }
  for (const l of [...settingsListeners]) l()
}

export function subscribeHolyricsSettings(listener: () => void): () => void {
  settingsListeners.add(listener)
  return () => { settingsListeners.delete(listener) }
}

/** O que as Configurações mostram embaixo do botão: a resposta do teste ou o último estado do palco. */
export interface HolyricsStatus { ok: boolean; text: string }

let status: HolyricsStatus | null = null
const statusListeners = new Set<() => void>()

export function getHolyricsStatus(): HolyricsStatus | null { return status }

export function setHolyricsStatus(next: HolyricsStatus | null): void {
  if (next === status || (next && status && next.ok === status.ok && next.text === status.text)) return
  status = next
  for (const l of [...statusListeners]) l()
}

export function subscribeHolyricsStatus(listener: () => void): () => void {
  statusListeners.add(listener)
  return () => { statusListeners.delete(listener) }
}

/**
 * O estado em palavras simples de um resultado: conectado, sem resposta (também o endereço
 * recusado), código recusado ou falta permissão (com o aviso do pedido aberto no Holyrics).
 * Outro erro (resposta estranha, ação fora da lista) dá nulo: só vai pro console.
 */
export function holyricsStatusOf(r: HolyricsResult): HolyricsStatus | null {
  if (r.ok) return { ok: true, text: HOLYRICS_TEXTS.connected }
  if (r.error === 'sem-resposta' || r.error === 'endereco') return { ok: false, text: HOLYRICS_TEXTS.noAnswer }
  if (r.error === 'codigo') return { ok: false, text: HOLYRICS_TEXTS.badCode }
  if (r.unauthorized && r.unauthorized.length > 0) {
    const missing = HOLYRICS_TEXTS.missing(r.unauthorized)
    return { ok: false, text: r.requestStatus === 'pending' ? `${missing} ${HOLYRICS_TEXTS.pending}` : missing }
  }
  return null
}

type Call = (a: HolyricsAction, body?: unknown) => Promise<HolyricsResult>

/** Um pedido que lança (o canal do app caiu) vira "sem resposta", nunca um erro pra cima. */
async function safe(call: Call, a: HolyricsAction, body?: unknown): Promise<HolyricsResult> {
  try {
    return await call(a, body)
  } catch {
    return { ok: false, error: 'sem-resposta', detail: 'canal' }
  }
}

const answer = (r: HolyricsResult) => holyricsStatusOf(r) ?? { ok: false, text: HOLYRICS_TEXTS.noAnswer }

/**
 * O "Testar conexão": GetTokenInfo (código e versão) e o CheckPermissions com as ações da
 * integração (que, faltando alguma, abre no Holyrics o pedido pro operador aprovar). Holyrics
 * mais antigo que o 2.25 não tem os dois: confere o código com o GetCurrentPresentation (2.19).
 */
export async function testHolyricsConnection(call: Call): Promise<HolyricsStatus> {
  const info = await safe(call, 'GetTokenInfo')
  if (!info.ok) {
    if (info.error !== 'resposta') return answer(info)
    return answer(await safe(call, 'GetCurrentPresentation'))
  }
  return answer(await safe(call, 'CheckPermissions', { actions: HOLYRICS_NEEDED_ACTIONS.join(',') }))
}

/** O pedido do App e da seção pelo canal do app de computador, com o endereço e o código sem espaço nas pontas. */
export function holyricsCallVia(
  bridgeCall: (i: { address: string; token: string; action: HolyricsAction; body?: unknown }) => Promise<HolyricsResult>,
  s: HolyricsSettings,
): Call {
  return (action, body) => bridgeCall({ address: s.address.trim(), token: s.token.trim(), action, body })
}
