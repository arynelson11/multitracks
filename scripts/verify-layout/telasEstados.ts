// Estados das demais telas da Parte 3 (faixa C) no verificador: uma janela ou página por estado,
// montada em telas.tsx, com o que conferir e o que abrir antes de medir. O run.mjs tem a mesma lista.
import { DELETE_COPY } from '../../src/components/library/libraryRows'
import { PRICING_COPY } from '../../src/components/pricing/pricingCatalog'
import { unfinishedSongText } from '../../src/lib/unfinishedSong'
import { LIBRARY_DELETE_NAME, UNFINISHED_NAME } from './pageFixtures'

export const TELA_ESTADOS = ['metronomo', 'padsnuvem', 'padsnuvem-editar', 'letra', 'cifra', 'teleprompter', 'teleprompter-vazio', 'teleprompter-letra', 'teleprompter-cifra', 'novidades', 'atualizacao', 'atualizacao-web', 'tour', 'tour-centro', 'download', 'download-ajuda', 'download-celular', 'aovivo', 'aovivo-cheio', 'aovivo-erro', 'adminlogin',
  // Manutenção (2026-11-27): o aviso da letra fora do repertório e a falha de renomear os pads.
  'letra-fora', 'padsnuvem-falha',
  // A onda de correção da manutenção: o envio em curso dos pads e a falha do apagar.
  'padsnuvem-salvando', 'padsnuvem-apagando', 'padsnuvem-apagar-falha',
  // Separador (Parte 3, faixa D): vistas soltas, em pages.tsx.
  'separador-inicio', 'separador-opcoes', 'separador-player',
  // As janelas do Separador de reserva, uma por vez por cima do player (revisão sep-2 I5).
  'separador-bpm', 'separador-voz', 'separador-publicar',
  // Biblioteca na Nuvem (Parte 3, partes 3 a 5): a vista solta, em pages.tsx. A lixeira aberta e a
  // lista carregando e vazia entraram na revisão macro (inicio-1 M7).
  'biblioteca', 'biblioteca-editar', 'biblioteca-excluir', 'biblioteca-carregando', 'biblioteca-vazia',
  // Planos (Parte 3, partes 3 a 5): a vista solta, em pages.tsx. O "Trocar de plano?" com o pé cheio
  // entrou na revisão macro (inicio-2 Minor 7).
  'planos', 'planos-oferta', 'planos-troca',
  // v1.4.27: a frase do palco da música que não terminou de abrir e saiu do repertório (o Toast âmbar).
  'aviso-nao-abriu'] as const
export type TelaEstado = (typeof TELA_ESTADOS)[number]

export function isTela(value: string): value is TelaEstado {
  return (TELA_ESTADOS as readonly string[]).includes(value)
}

/** O que tem de estar na tela em cada estado: sem isso a medida passaria sem medir a tela. */
export const TELA_EXPECT: Record<TelaEstado, { sel: string; text?: string; count?: number }> = {
  metronomo: { sel: '[role="dialog"] [role="switch"]' },
  padsnuvem: { sel: '[role="dialog"] [aria-current="true"]' },
  'padsnuvem-editar': { sel: '[role="dialog"] input[placeholder="Nome do conjunto"]' },
  letra: { sel: '[role="dialog"] [role="tab"][aria-selected="true"]', text: 'Letra' },
  cifra: { sel: '[role="dialog"] [role="tab"][aria-selected="true"]', text: 'Cifra' },
  teleprompter: { sel: 'h1' },
  'teleprompter-vazio': { sel: '[role="progressbar"]' },
  // 2026-11-29: a letra sincronizada, com a frase de agora e a próxima longas.
  'teleprompter-letra': { sel: '[data-teleprompter-next]' },
  // v1.4.31: a aba Cifra do teleprompter com uma cifra longa (a caixa da cifra, que rola de lado se precisar).
  'teleprompter-cifra': { sel: '[data-teleprompter-chords] pre' },
  novidades: { sel: '[role="dialog"] li' },
  atualizacao: { sel: '[role="status"] button' },
  'atualizacao-web': { sel: '[role="status"] button', text: 'Atualizar' },
  tour: { sel: '[data-tour-spotlight]' },
  'tour-centro': { sel: '[data-tour-backdrop]' },
  download: { sel: 'main#conteudo [data-feature]' },
  'download-ajuda': { sel: 'main#conteudo code' },
  // O ramo do celular: o guia de instalar do iPhone (o primeiro passo é o Compartilhar; no
  // computador o primeiro passo é o da câmera, sem negrito).
  'download-celular': { sel: 'main#conteudo ol li:first-child strong', text: 'Compartilhar' },
  aovivo: { sel: '[role="dialog"] li [aria-pressed="true"]' },
  'aovivo-cheio': { sel: '[role="dialog"] li:nth-child(6) [aria-pressed]' },
  'aovivo-erro': { sel: '[role="dialog"] [role="alert"]' },
  adminlogin: { sel: 'form input[type="password"]' },
  'letra-fora': { sel: '[role="dialog"] [role="alert"]' },
  'padsnuvem-falha': { sel: '[role="dialog"] li [role="alert"]' },
  'padsnuvem-salvando': { sel: '[role="dialog"] li button[aria-busy="true"]', text: 'Salvando...' },
  'padsnuvem-apagando': { sel: '[role="dialog"] li button[aria-busy="true"]', text: 'Apagando...' },
  'padsnuvem-apagar-falha': { sel: '[role="dialog"] li [role="alert"]', text: 'Não deu pra apagar agora. Confira a internet e tente de novo.' },
  'separador-inicio': { sel: '[data-separator-home] [data-separation-id="v6"]' },
  'separador-opcoes': { sel: '[data-separator-options] section button', text: 'Vocais, Instrumental2 faixas' },
  'separador-player': { sel: '[data-separator-player] [data-track-strip]:nth-of-type(8) button[data-touch-exception="ms"]', text: 'M' },
  'separador-bpm': { sel: '[role="dialog"] button[aria-label="Mover o 1 um tempo pra frente"]' },
  'separador-voz': { sel: '[role="dialog"] [data-cue-row]' },
  'separador-publicar': { sel: '[role="dialog"] [data-cloud-form] [role="switch"]' },
  // 9 desde a v1.4.27 (a música preparando).
  biblioteca: { sel: '[role="dialog"] [data-library] [data-library-row]', count: 9 },
  'biblioteca-editar': { sel: '[role="dialog"] [data-library-edit="b1"] input[inputmode="decimal"]' },
  // A lixeira por cima da Biblioteca, com o texto de antes e o nome de 80 caracteres.
  'biblioteca-excluir': { sel: '[role="dialog"] p.leading-relaxed', text: DELETE_COPY.body(LIBRARY_DELETE_NAME, 'cloud'), count: 1 },
  'biblioteca-carregando': { sel: '[role="dialog"] [data-library] [role="tabpanel"] [role="status"]', text: 'Carregando a biblioteca...' },
  'biblioteca-vazia': { sel: '[role="dialog"] [data-library] [role="tabpanel"] p', text: 'Nenhuma música pessoal encontrada.' },
  planos: { sel: '[role="dialog"] [data-plan-card]', count: 4 },
  'aviso-nao-abriu': { sel: '[role="status"] > div', text: unfinishedSongText([UNFINISHED_NAME]), count: 1 },
  // O "Trocar de plano?" por cima dos Planos (o pé com os três avisos vem das props, em pages.tsx).
  'planos-troca': { sel: '[role="dialog"] p.leading-relaxed', text: PRICING_COPY.switchBody('Studio Anual', 'R$ 1.078,80', '/ano', 'Pro Mensal'), count: 1 },
  'planos-oferta': { sel: '[role="dialog"] [data-plan-card="pro_mensal"] [data-offer]' },
}

/** Toque de ponteiro (click com detail 1), como o dedo. */
export function tapTela(selector: string): void {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) throw new Error(`não achei ${selector} pra abrir`)
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
}

/** Abre a linha do primeiro conjunto (Renomear ou Apagar), toca no botão de enviar e espera o que tem de aparecer. */
async function sendPad(open: 'Renomear' | 'Apagar', send: 'Salvar' | 'Apagar', wait: string): Promise<void> {
  for (let i = 0; i < 50 && !document.querySelector(`button[aria-label^="${open}"]`); i++) await new Promise((r) => setTimeout(r, 50))
  tapTela(`button[aria-label^="${open}"]`)
  await new Promise((r) => setTimeout(r, 50))
  const button = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] li button')].find((b) => b.textContent?.trim() === send)
  if (!button) throw new Error(`não achei o ${send} da linha`)
  button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  for (let i = 0; i < 50 && !document.querySelector(wait); i++) await new Promise((r) => setTimeout(r, 50))
}

/** O que abrir depois de montar (abas, edição, ajuda). */
export const TELA_PREPARE: Partial<Record<TelaEstado, () => void | Promise<void>>> = {
  // A lista vem do fetch: espera o primeiro Renomear aparecer e toca nele.
  'padsnuvem-editar': async () => {
    for (let i = 0; i < 50 && !document.querySelector('button[aria-label^="Renomear"]'); i++) await new Promise((r) => setTimeout(r, 50))
    tapTela('button[aria-label^="Renomear"]')
  },
  // O envio em curso (o PATCH e o DELETE ficam presos, telas.tsx) e o apagar recusado (500).
  'padsnuvem-salvando': () => sendPad('Renomear', 'Salvar', '[role="dialog"] li button[aria-busy="true"]'),
  'padsnuvem-apagando': () => sendPad('Apagar', 'Apagar', '[role="dialog"] li button[aria-busy="true"]'),
  'padsnuvem-apagar-falha': () => sendPad('Apagar', 'Apagar', '[role="dialog"] li [role="alert"]'),
  // Renomear e Salvar com o servidor recusando (telas.tsx responde 500 ao PATCH neste estado).
  'padsnuvem-falha': async () => {
    for (let i = 0; i < 50 && !document.querySelector('button[aria-label^="Renomear"]'); i++) await new Promise((r) => setTimeout(r, 50))
    tapTela('button[aria-label^="Renomear"]')
    await new Promise((r) => setTimeout(r, 50))
    const salvar = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] li button')].find((b) => b.textContent?.trim() === 'Salvar')
    if (!salvar) throw new Error('não achei o Salvar da edição')
    salvar.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
    for (let i = 0; i < 50 && !document.querySelector('[role="dialog"] li [role="alert"]'); i++) await new Promise((r) => setTimeout(r, 50))
  },
  cifra: () => tapTela('[role="dialog"] [role="tab"]:nth-child(2)'),
  'teleprompter-cifra': () => tapTela('[role="tablist"] [role="tab"]:nth-child(2)'),
  'download-ajuda': () => tapTela('button[aria-label="Como instalar no Mac"]'),
}
