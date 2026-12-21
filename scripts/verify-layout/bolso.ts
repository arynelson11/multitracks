// Estados do palco de bolso (StagePocket) no verificador: o palco novo nas telas em que a mesa não cabe, com os
// mesmos dados de pior caso da mesa (fixture.ts). Nada daqui entra no app.
import type { PocketTab } from '../../src/components/stage/pocket/pocketParts'
import type { SongWords } from '../../src/components/stage/pocket/PocketWords'
import type { StageView } from '../../src/lib/stageContracts'
import { describe } from './check'
import type { Failure } from './check'
import { viewFor } from './fixture'
import type { Estado } from './fixture'

interface BolsoCase { tab: PocketTab; from: Estado; patch?: Partial<StageView>; words?: SongWords | null; alert?: boolean; tracks?: boolean }

const LETRA = ['Grande é o Senhor e mui digno de louvor', 'Na cidade do nosso Deus, seu santo monte', 'Alegria de toda a terra', 'Grande é o Senhor em quem nós temos a vitória', 'E que nos ajuda contra o inimigo', 'Por isso diante dele nos prostramos']
const tag = (s: number) => `[${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}]`
export const WORDS: SongWords = {
  lyrics: LETRA.join('\n'), lyricsSynced: LETRA.map((l, i) => `${tag(80 + i * 6)} ${l}`).join('\n'),
  chords: 'Tom: F#\n\nF#          B        C#\nGrande é o Senhor e mui digno de louvor\nD#m         B             C#4  C#\nNa cidade do nosso Deus, seu santo monte', originalKey: 'F#', pitch: 2,
}

/** Um estado por parte, e os piores casos da barra, do transporte e do EDITAR. */
export const BOLSO: Record<string, BolsoCase> = {
  'bolso-secoes': { tab: 'secoes', from: 'normal' },
  'bolso-contando': { tab: 'secoes', from: 'contando', alert: true },
  'bolso-editar': { tab: 'secoes', from: 'editar' },
  'bolso-compasso': { tab: 'secoes', from: 'editar' },
  'bolso-convite': { tab: 'secoes', from: 'livre' },
  'bolso-selo': { tab: 'repertorio', from: 'selo', alert: true },
  'bolso-mixer': { tab: 'mixer', from: 'normal' },
  'bolso-canais': { tab: 'mixer', from: 'normal', patch: { channelEditMode: true, isPlaying: false } },
  'bolso-familia': { tab: 'mixer', from: 'familia-editar' },
  'bolso-aviso': { tab: 'mixer', from: 'familia-aviso' },
  'bolso-repertorio': { tab: 'repertorio', from: 'normal' },
  'bolso-pads': { tab: 'pads', from: 'pads' },
  'bolso-letra': { tab: 'letra', from: 'normal', words: WORDS },
  'bolso-cifra': { tab: 'letra', from: 'normal', words: { ...WORDS, lyrics: null, lyricsSynced: null } },
  'bolso-sem-letra': { tab: 'letra', from: 'normal', words: null },
  'bolso-tom': { tab: 'mixer', from: 'tom' },
  'bolso-semtom': { tab: 'mixer', from: 'semtom' },
  'bolso-faixas': { tab: 'secoes', from: 'normal', tracks: true },
  'bolso-vazio': { tab: 'secoes', from: 'normal', patch: { song: null, sections: [], currentSection: -1, channels: [], isPlaying: false, click: { channelId: null, on: false }, grid: null } },
}
export const isBolso = (estado: string | null): estado is string => estado !== null && estado in BOLSO
/** A janela do app de computador nunca fica menor que 900x600 (electron/main.ts): abaixo disso não há HOST. */
const DESKTOP_MIN_W = 900
export const bolsoView = (c: BolsoCase): StageView => {
  const view = { ...viewFor(c.from), ...c.patch }
  return window.innerWidth >= DESKTOP_MIN_W ? view : { ...view, app: { ...view.app, isDesktop: false, hostActive: false } }
}

// ---------- Conferência ----------

const tap = (sel: string) => {
  const el = document.querySelector<HTMLElement>(sel)
  if (!el) throw new Error(`não achei ${sel} pra abrir`)
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
}
export const BOLSO_PREPARE: Record<string, () => void> = {
  'bolso-tom': () => tap('[data-tom]'),
  'bolso-semtom': () => tap('[data-tom]'),
  'bolso-compasso': () => [...document.querySelectorAll<HTMLElement>('[data-pocket-deck] button')].find((b) => b.textContent?.startsWith('COMPASSO'))?.click(),
}

/** O que prova que o estado montou (no iPad em pé e na janela larga as seções ficam junto da outra parte). */
const PROOF: Record<string, string> = {
  'bolso-secoes': '[data-section-pad][data-state="atual"]', 'bolso-contando': '[data-testid="faixa-armada"] [data-testid="bolinha-contagem"]',
  'bolso-editar': '[aria-label="Marcar seção"]', 'bolso-compasso': '[aria-expanded="true"]', 'bolso-convite': '[data-tour="secoes"] p',
  'bolso-selo': '[data-pocket-part] [data-livre-badge]', 'bolso-mixer': '[data-channel-strip]', 'bolso-canais': '[data-edit-layer]',
  'bolso-familia': '[data-family-note]', 'bolso-aviso': '[data-held-song]', 'bolso-repertorio': '[data-row]', 'bolso-pads': '[data-note][aria-pressed="true"]',
  'bolso-letra': '[aria-current="true"]', 'bolso-cifra': 'pre', 'bolso-sem-letra': '[data-pocket-part="letra"] p', 'bolso-tom': '[data-key-grid]',
  'bolso-semtom': '[data-define-original]', 'bolso-faixas': '[role="menuitem"]', 'bolso-vazio': '[data-pocket-song]',
}
export function expectBolso(estado: string): void {
  if (!document.querySelector(PROOF[estado])) throw new Error(`estado ${estado} não montou: falta ${PROOF[estado]}`)
}

/**
 * O que tem de estar à vista em toda tela e em toda parte ("quero tudo aparente", pedido do dono em
 * 2026-12-20): some um num tamanho, o verificador reprova.
 */
const ALWAYS: ReadonlyArray<{ what: string; sel: string; song?: true; sections?: true }> = [
  { what: 'o Play', sel: '[data-tour="play"]' }, { what: 'o COMEÇO', sel: '[data-pocket-transport] [data-armed]' },
  { what: 'a música anterior', sel: '[aria-label="Música anterior"]' }, { what: 'a próxima música', sel: '[aria-label="Próxima música"]' },
  { what: 'o LOOP e o CLICK', sel: '[data-pocket-transport] [aria-pressed]' }, { what: 'a pré-contagem', sel: '[data-tour="precontagem"]' },
  { what: 'o tempo', sel: '[data-pocket-time]' }, { what: 'o PRINCIPAL', sel: '[data-pocket-master] [role="slider"]' }, { what: 'o mudo geral', sel: '[aria-label="Mudo geral"]' },
  { what: 'a música', sel: '[data-song-name]' }, { what: 'o TOM', sel: '[data-tom]', song: true }, { what: 'descer o tom', sel: '[aria-label="Descer meio tom"]', song: true }, { what: 'subir o tom', sel: '[aria-label="Subir meio tom"]', song: true },
  { what: 'a seção de agora', sel: '[data-now-bar]', sections: true }, { what: 'o INÍCIO', sel: '[data-tour="inicio"]' }, { what: 'a BIBLIOTECA', sel: '[data-tour="biblioteca"]' },
  { what: 'o FAIXAS', sel: '[data-tour="faixas"]' }, { what: 'o EDITAR', sel: '[data-tour="editar"]' }, { what: 'o CONFIG', sel: '[data-tour="config"]' }, { what: 'o SAIR', sel: '[data-pocket-bar] [data-armed]' },
  { what: 'a aba do mixer', sel: '[data-pocket-tab="mixer"]' }, { what: 'a aba do repertório', sel: '[data-pocket-tab="repertorio"]' }, { what: 'a aba dos pads', sel: '[data-pocket-tab="pads"]' }, { what: 'a aba da letra', sel: '[data-pocket-tab="letra"]' },
]
/** As partes fixas da tela, que nunca ficam uma em cima da outra nem fora dela. */
const FIXED = ['[data-pocket-bar]', '[data-pocket-song]', '[data-pocket-now]', '[role="tablist"][aria-label="Partes do palco"]', '[data-pocket-part]', '[data-pocket-dock]']
/** Altura mínima da parte de cada aba: menos que isso não dá pra usar (90 na tela de 320 px, com o pior caso de nomes, e 100 no Android deitado). */
const partMin = () => (window.innerWidth < 350 ? 90 : window.innerHeight < 320 ? 100 : 110)

const px = (n: number) => `${n.toFixed(1)}px`
const inside = (r: DOMRect) => r.width > 0 && r.height > 0 && r.left >= -0.5 && r.top >= -0.5 && r.right <= window.innerWidth + 0.5 && r.bottom <= window.innerHeight + 0.5

export function bolsoStructure(estado: string): Failure[] {
  const view = bolsoView(BOLSO[estado])
  const out: Failure[] = []
  const add = (selector: string, detail: string) => out.push({ kind: 'estrutura', selector, text: '', detail })
  for (const { what, sel, song, sections } of ALWAYS) {
    if ((song && !view.song) || (sections && view.sections.length === 0)) continue
    if (![...document.querySelectorAll(sel)].some((el) => inside(el.getBoundingClientRect()))) add('[data-stage-pocket]', `${what} não está à vista`)
  }
  const boxes = FIXED.flatMap((sel) => [...document.querySelectorAll(sel)].map((el) => ({ sel, el, r: el.getBoundingClientRect() }))).filter((b) => b.r.width > 0 && b.r.height > 0)
  const deckHeads = document.querySelector('[data-stage-pocket="lado"]') !== null
  boxes.forEach((a, i) => {
    if (!inside(a.r) && !(deckHeads && a.sel === '[data-pocket-song]')) add(describe(a.el), `sai da janela: de ${px(a.r.left)}, ${px(a.r.top)} a ${px(a.r.right)}, ${px(a.r.bottom)}`)
    for (const b of boxes.slice(i + 1)) {
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
      if (w > 1 && h > 1) add(describe(a.el), `fica por cima de ${b.sel} em ${px(w)} x ${px(h)}`)
    }
  })
  const part = document.querySelector('[data-pocket-part]')
  if (part && part.clientHeight < partMin()) add('[data-pocket-part]', `sobram só ${part.clientHeight}px pra aba (mínimo ${partMin()}px)`)
  return out
}
