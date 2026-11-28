// Estados das telas da faixa B da Parte 3 no verificador de layout (login, Criar nova senha e as
// Configurações em cada aba): a lista, o que abrir depois de montar e o que conferir. A página
// em si fica em TelasBPage.tsx. Nada daqui entra no app.
import type { HolyricsResult } from '../../src/lib/holyrics/request'
import { setHolyricsStatus, writeHolyricsSettings } from '../../src/lib/holyrics/settings'

export const ESTADOS_B = [
  'login', 'criarconta', 'recuperar', 'novasenha',
  'config-perfil', 'config-geral', 'config-holyrics', 'config-buses', 'config-novidades', 'config-assinatura', 'config-sobre',
] as const
export type EstadoB = (typeof ESTADOS_B)[number]

export function parseEstadoB(value: string | null): EstadoB | null {
  return (ESTADOS_B as readonly string[]).includes(value ?? '') ? (value as EstadoB) : null
}


const TAB: Partial<Record<EstadoB, string>> = {
  'config-geral': 'Geral', 'config-holyrics': 'Geral', 'config-buses': 'Buses', 'config-novidades': 'Novidades', 'config-assinatura': 'Assinatura', 'config-sobre': 'Sobre',
}

/** Clique de ponteiro no botão que tem este texto (a troca de modo do login, a aba das Configurações). */
function tapByText(selector: string, text: string): void {
  const el = Array.from(document.querySelectorAll<HTMLElement>(selector)).find((b) => b.textContent?.trim() === text)
  if (!el) throw new Error(`não achei ${selector} "${text}" pra abrir`)
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
}

/**
 * Antes de montar: o `config-holyrics` simula o canal do app de computador (o Electron) e deixa
 * a seção Holyrics ligada, com o endereço comprido e a resposta mais comprida do teste de conexão.
 */
export function setupB(estado: EstadoB): void {
  if (estado !== 'config-holyrics') return
  const holyricsCall = async (): Promise<HolyricsResult> => ({ ok: false, error: 'sem-resposta' })
  window.playbackDesktop = { isElectron: true, holyricsCall } as unknown as NonNullable<Window['playbackDesktop']>
  writeHolyricsSettings({ enabled: true, address: '192.168.100.200:65535', token: 'codigo-de-acesso-comprido-0123456789' })
  setHolyricsStatus({ ok: false, text: HOLYRICS_LONGEST })
}

export function prepareB(estado: EstadoB): (() => void) | undefined {
  if (estado === 'criarconta') return () => tapByText('button', 'Criar conta')
  if (estado === 'recuperar') return () => tapByText('button', 'Esqueceu sua senha?')
  const tab = TAB[estado]
  return tab ? () => tapByText('[role="tab"]', tab) : undefined
}

/** O estado montou? Senão a combinação sai como erro, nunca como aprovada. */
export function expectB(estado: EstadoB): void {
  const want: Record<EstadoB, [string, string]> = {
    login: ['h2', 'Entrar'],
    criarconta: ['h2', 'Criar conta'],
    recuperar: ['h2', 'Recuperar senha'],
    novasenha: ['h1', 'Criar nova senha'],
    'config-perfil': ['[role="tab"][aria-selected="true"]', 'Perfil'],
    'config-geral': ['[role="tab"][aria-selected="true"]', 'Geral'],
    'config-holyrics': ['[role="tab"][aria-selected="true"]', 'Geral'],
    'config-buses': ['[role="tab"][aria-selected="true"]', 'Buses'],
    'config-novidades': ['[role="tab"][aria-selected="true"]', 'Novidades'],
    'config-assinatura': ['[role="tab"][aria-selected="true"]', 'Assinatura'],
    'config-sobre': ['[role="tab"][aria-selected="true"]', 'Sobre'],
  }
  const [sel, text] = want[estado]
  const el = document.querySelector(sel)
  if (!el) throw new Error(`estado ${estado} não montou: falta ${sel}`)
  if (el.textContent?.trim() !== text) throw new Error(`estado ${estado}: ${sel} mostra "${el.textContent ?? ''}", esperado "${text}"`)
  if (estado.startsWith('config-') && !document.querySelector('[role="tabpanel"]')?.textContent?.trim()) throw new Error(`estado ${estado}: aba vazia`)
  // Holyrics no app de computador: a chave, os campos e a resposta mais comprida embaixo.
  if (estado === 'config-holyrics') {
    const section = document.querySelector('[data-settings-holyrics]')
    if (!section?.querySelector('input[type="password"]')) throw new Error('estado config-holyrics: falta o campo do código de acesso')
    if (section.querySelector('[role="status"]')?.textContent !== HOLYRICS_LONGEST) throw new Error('estado config-holyrics: falta a resposta comprida')
  }
}

/** A resposta mais comprida do teste de conexão (todas as ações faltando e o pedido aberto). */
export const HOLYRICS_LONGEST =
  'Falta permissão no código de acesso: SearchLyrics, ShowLyrics, GetCurrentPresentation, ActionGoToIndex, ActionGoToSlideDescription, GetSlideDescriptions. O Holyrics abriu um pedido pra liberar: aprove lá.'
