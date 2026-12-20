// Estados da tela da Separação (src/components/separation/studio/) no verificador: a lista, a sessão de
// mentira de cada um (como a de src/test/separationSession.ts, com ondas e o pior caso de texto), o que
// abrir depois de montar, o que conferir e as regras de estrutura da tela. A página fica em
// SeparacaoPage.tsx, e a sessão entra no lugar do `useSeparationSession` só neste build (fakes/). Nada
// daqui entra no app. O run.mjs tem a mesma lista.
import { BPM_COPY, CLICK_COPY, CLOUD_COPY, DOWNLOAD_ERROR, GUIDE_COPY, VOICE_COPY } from '../../src/components/separation/toolsCopy'
import { DESK_COPY } from '../../src/components/separation/studio/studioCopy'
import type { SessionStem } from '../../src/hooks/separation/useSeparationTracks'
import type { SeparationSession } from '../../src/hooks/useSeparationSession'
import type { EngineSnapshot, MixEngine, MixState } from '../../src/lib/separation/mixEngine'
import { sepPrefsKey } from '../../src/lib/separation/sepPrefs'
import { CLICK_ID, GUIDE_ID } from '../../src/lib/separation/tracks'
import { GUIDE_DYNAMICS, GUIDE_SECTIONS, type VoiceCue } from '../../src/lib/separation/voiceGuide'
import { PEAKS_PER_SECOND, type WavePeaks } from '../../src/lib/separation/waveform'
import { describe, type Failure } from './check'

export const SEPARACAO_ESTADOS = [
  'separacao-seis', 'separacao-oito', 'separacao-abrindo', 'separacao-falhou', 'separacao-sem-bpm', 'separacao-livre',
  'separacao-guia', 'separacao-bpm', 'separacao-baixar', 'separacao-nuvem', 'separacao-tom', 'separacao-levar', 'separacao-atualizar',
] as const
export type SeparacaoEstado = (typeof SEPARACAO_ESTADOS)[number]
export const parseSeparacao = (value: string | null): SeparacaoEstado | null => SEPARACAO_ESTADOS.find((e) => e === value) ?? null

export const SEP_ID = 'sep_verificador'
export const SONG_NAME = 'Canção de Teste do Verificador (Ao Vivo no Encontro de Sábado com Nome Bem Comprido)'
export const ARTIST = 'Ministério de Teste e Convidados Especiais da Região'
/** 4 minutos e 14 segundos. */
const DURATION = 254

const noop = () => {}
const yes = async () => true
const nothing = async () => {}

/** Uma faixa com o nome e a cor antigos, como nas separações já gravadas: a tela mostra os de hoje. */
const stem = (id: string, name: string): SessionStem => ({ id, name, url: `https://exemplo.test/${id}.mp3`, key: `${id}.mp3`, color: '#ef4444' })
const SIX = [stem('drums', 'Bateria'), stem('bass', 'Baixo'), stem('guitar', 'Guitarra'), stem('piano', 'Piano/TeCL'), stem('vocals', 'Vocais'), stem('other', 'Outros/Fx')]
const EIGHT = [stem(CLICK_ID, 'Metrônomo'), stem(GUIDE_ID, 'Voz Guia'), ...SIX]
const TWO = [stem('vocals', 'Vocais'), stem('no_vocals', 'Instrumental')]

/** Uma onda inventada, diferente por faixa e igual em toda rodada. */
function peaksOf(n: number): WavePeaks {
  const size = DURATION * PEAKS_PER_SECOND
  const max = Int8Array.from({ length: size }, (_, i) => 16 + 108 * Math.abs(Math.sin(i * 0.013 * (n + 2)) * Math.cos(i * 0.0019 + n)))
  return { max, min: max.map((v) => -v), rms: max.map((v) => v * 0.55) }
}

/** As partes mais comuns e as de nome mais comprido do catálogo, com uma dinâmica no meio. */
const byLength = [...GUIDE_SECTIONS].sort((a, b) => b.label.length - a.label.length).slice(0, 4)
const COMMON = ['Intro', 'Verso 1', 'Pré-Refrão', 'Refrão 1', 'Interlúdio', 'Refrão 2', 'Ponte'].flatMap((l) => GUIDE_SECTIONS.filter((o) => o.label === l))
const longestDynamic = [...GUIDE_DYNAMICS].sort((a, b) => b.label.length - a.label.length)[0]
const CUES: VoiceCue[] = [...COMMON, longestDynamic, ...byLength].map((o, i) => ({ ...o, id: `m${i}`, time: i * 20.5 }))

interface Case {
  stems: SessionStem[]
  audio?: Partial<EngineSnapshot>
  mix?: Record<string, Partial<MixState>>
  at?: number
  cues?: VoiceCue[]
  click?: Partial<SeparationSession['click']>
  guide?: Partial<SeparationSession['guide']>
  files?: Partial<SeparationSession['files']>
  save?: SeparationSession['save']['state']
}
const CLOUD: SeparationSession['files']['cloud'] = { cover: null, publishGlobal: false, saving: false, progress: 0, status: '', message: null }
const UNCLEAR = 'Pulso pouco claro nessa música (Bateria). Confira o BPM em "Bater o tempo".'

/** Tocando, com o click e a voz guia, um mudo, um solo, um pan e uma faixa baixando. */
const FULL: Case = {
  stems: EIGHT, cues: CUES, at: 95, mix: { guitar: { muted: true }, vocals: { soloed: true }, piano: { pan: -0.4, volume: 0.5 } },
}
const CASES: Record<SeparacaoEstado, Case> = {
  'separacao-seis': { stems: SIX, cues: CUES, at: 41 },
  'separacao-oito': { ...FULL, audio: { playing: true }, click: { meter: '12/8', grid: { bpm: 72.5, beatsPerBar: 12, firstBar: 1.2 } }, files: { downloadingId: 'bass' } },
  // Nenhuma faixa chegou: a duração é zero, o Play espera e a frase aparece embaixo.
  'separacao-abrindo': {
    stems: SIX, audio: { waiting: true, duration: 0, progress: 0.07, status: { drums: 'carregando', bass: 'esperando', guitar: 'esperando', piano: 'esperando', vocals: 'esperando', other: 'esperando' } },
    click: { bpmKnown: false, grid: null },
  },
  'separacao-falhou': { stems: SIX, cues: CUES, save: 'falhou', audio: { progress: 0.7, status: { drums: 'pronta', bass: 'pronta', guitar: 'falhou', piano: 'pronta', vocals: 'carregando', other: 'esperando' } } },
  'separacao-sem-bpm': { stems: TWO, save: 'salvando', click: { bpm: '120', bpmKnown: false, grid: null } },
  'separacao-livre': { stems: SIX, cues: CUES },
  'separacao-guia': { ...FULL, guide: { pending: true, message: VOICE_COPY.detectError('') } },
  'separacao-bpm': { ...FULL, click: { info: UNCLEAR, message: BPM_COPY.clickError, shift: -11, offsetMs: -120, sel: { type: 'Saw', subdivision: 'quarter' } } },
  'separacao-baixar': { ...FULL, files: { downloadError: DOWNLOAD_ERROR, downloadingId: 'other' } },
  'separacao-nuvem': { ...FULL, files: { cloud: { ...CLOUD, cover: new File(['x'], 'capa-do-encontro-de-sabado-com-a-banda-toda.png', { type: 'image/png' }), publishGlobal: true, message: CLOUD_COPY.error('') } } },
  'separacao-tom': { stems: SIX, cues: CUES },
  'separacao-levar': { ...FULL, guide: { pending: true } },
  'separacao-atualizar': { ...FULL, guide: { pending: true } },
}

export function sessionFor(estado: SeparacaoEstado): SeparationSession {
  const c = CASES[estado]
  const { stems } = c
  const ready = Object.fromEntries(stems.map((s) => [s.id, 'pronta' as const]))
  const audio: EngineSnapshot = { playing: false, waiting: false, duration: DURATION, progress: 1, status: ready, ...c.audio }
  const at = c.at ?? 0
  const engine = {
    playing: audio.playing, now: () => at, checkEnd: noop, play: nothing, pause: noop, seek: noop, setCycle: noop, retry: noop, unload: noop, reload: noop,
    level: () => 0.7, masterLevel: () => 0.8,
  } as unknown as MixEngine
  const cues = c.cues ?? []
  const peaks = Object.fromEntries(stems.flatMap((s, n) => (audio.status[s.id] === 'pronta' ? [[s.id, peaksOf(n)] as const] : [])))
  const mix = Object.fromEntries(stems.map((s) => [s.id, { volume: 1, pan: 0, muted: false, soloed: false, ...c.mix?.[s.id] }]))
  const meta = { songName: SONG_NAME, artist: ARTIST, songKey: 'F#' }
  return {
    meta, setMeta: noop,
    tracks: { engine, audio, stems, mix, master: 1, peaks, setMix: noop, clearMix: noop, setMaster: noop, putGenerated: noop },
    click: {
      bpm: '72.5', bpmKnown: true, meter: '4/4', accent: true, shift: 0, offsetMs: 0, sel: { type: 'Classic', subdivision: 'quarter' }, grid: { bpm: 72.5, beatsPerBar: 4, firstBar: 1.2 },
      hasClick: stems.some((s) => s.id === CLICK_ID), info: '', busy: null, message: null, setBpm: noop, step: noop, tap: noop, scale: noop, setMeter: noop, setAccent: noop, moveOne: noop,
      nudge: noop, setSel: noop, detect: nothing, generate: yes, ...c.click,
    },
    guide: {
      cues, pending: false, hasGuide: stems.some((s) => s.id === GUIDE_ID), busy: null, message: null, add: noop, remove: noop, setTime: noop, move: noop, clear: noop,
      detect: nothing, commit: nothing, render: async () => null, ...c.guide,
    },
    files: { format: 'wav', setFormat: noop, downloadingId: null, downloadError: null, download: nothing, publish: yes, setCloud: noop, resetCloud: noop, cloud: CLOUD, ...c.files },
    save: { id: SEP_ID, state: c.save ?? 'salvo', saved: true, now: yes, late: noop },
    current: () => ({ id: SEP_ID, createdAt: 1, ...meta, bpm: '72.5', voiceCues: cues, stems }),
    publish: yes,
  }
}

/** Antes de montar: a música já levada com outro click, outra voz guia e sem seção nenhuma, pra oferecer a atualização. */
export function setupSeparacao(estado: SeparacaoEstado): void {
  if (estado === 'separacao-atualizar') localStorage.setItem(sepPrefsKey(SEP_ID), JSON.stringify({ taken: { click: 'click_1.wav', guide: 'voz_guia_1.wav', sections: '' } }))
}

const shown = (el: Element): boolean => el.getClientRects().length > 0

/** Toque de ponteiro no primeiro à vista (a ferramenta tem um botão em cima e outro na barra do celular). */
function tap(selector: string, text?: string): void {
  const el = [...document.querySelectorAll<HTMLElement>(selector)].find((e) => shown(e) && (text === undefined || e.textContent?.trim() === text))
  if (!el) throw new Error(`não achei ${selector}${text ? ` "${text}"` : ''} à vista pra abrir`)
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export const SEPARACAO_PREPARE: Partial<Record<SeparacaoEstado, () => void | Promise<void>>> = {
  // O LOOP sem trecho marcado pega a seção que está tocando.
  'separacao-oito': () => tap(`button[title="${DESK_COPY.loopTitle}"]`),
  'separacao-guia': async () => {
    tap('[data-tool-button="guia"]')
    await wait(100)
    tap('[data-tool-panel="guia"] button', GUIDE_COPY.showAll(GUIDE_SECTIONS.length))
  },
  'separacao-bpm': () => tap('[data-display-bpm]'),
  'separacao-baixar': () => tap('[data-tool-button="baixar"]'),
  'separacao-nuvem': async () => {
    tap('[data-tool-button="baixar"]')
    await wait(100)
    tap('[data-tool-panel="baixar"] [data-panel-foot] button')
  },
  'separacao-tom': () => tap('[data-key-button]'),
  'separacao-levar': () => tap('[data-send-button]'),
  'separacao-atualizar': () => tap('[data-send-button]'),
}

const EXPECT: Record<SeparacaoEstado, { sel: string; text?: string; count?: number }> = {
  'separacao-seis': { sel: '[data-send-button][data-sent="false"]', count: 1 },
  'separacao-oito': { sel: '[data-cycle][data-on="true"]', count: 1 },
  'separacao-abrindo': { sel: '[data-separation-studio] > [role="status"] > div', text: DESK_COPY.waiting },
  'separacao-falhou': { sel: '[data-track-lane="guitar"][data-state="falhou"] button', text: DESK_COPY.retry },
  'separacao-sem-bpm': { sel: '[data-display-bpm] b', text: '–' },
  'separacao-livre': { sel: '[data-studio-ad] [data-house-ad="separation-done"]', count: 1 },
  'separacao-guia': { sel: '[data-tool-panel="guia"] [data-cue-chip]', count: GUIDE_SECTIONS.length },
  'separacao-bpm': { sel: '[data-tool-panel="bpm"] [data-panel-foot] button', text: CLICK_COPY.redo },
  'separacao-baixar': { sel: '[data-tool-panel="baixar"] [data-download-row]', count: 8 },
  'separacao-nuvem': { sel: '[role="dialog"] [data-cloud-form] [role="switch"]', count: 1 },
  'separacao-tom': { sel: '[data-key-picker] button', count: 12 },
  'separacao-levar': { sel: '[data-send-dialog="perguntar"] [data-send-track]', count: 8 },
  'separacao-atualizar': { sel: '[data-send-dialog="no-repertorio"] button', text: GUIDE_COPY.update },
}

/** O estado montou, com todas as faixas? Senão a combinação sai como erro, nunca como aprovada. */
export function expectSeparacao(estado: SeparacaoEstado): void {
  const { sel, text, count } = EXPECT[estado]
  const found = document.querySelectorAll(sel)
  if (found.length === 0) throw new Error(`estado ${estado} não montou: falta ${sel}`)
  if (count !== undefined && found.length !== count) throw new Error(`estado ${estado}: ${found.length} de ${sel}, esperado ${count}`)
  if (text !== undefined && found[0].textContent?.trim() !== text) throw new Error(`estado ${estado}: ${sel} mostra "${found[0].textContent ?? ''}", esperado "${text}"`)
  const lanes = document.querySelectorAll('[data-studio-track]').length
  if (lanes !== CASES[estado].stems.length) throw new Error(`estado ${estado}: ${lanes} faixas na mesa, esperado ${CASES[estado].stems.length}`)
}

/** As partes da tela de cima pra baixo; as que não existem no tamanho (ou no estado) ficam de fora. */
const BANDS = ['[data-studio-bar]', '[data-studio-lens]', '[data-studio-scroll]', '[data-studio-ad]', '[data-studio-keys]', '[data-studio-nav]']
const px = (v: number): string => `${Math.round(v * 10) / 10}px`

/**
 * Tudo à vista em qualquer tela (pedido do dono, 2026-12-20: "quero tudo aparente"): cada controle da mesa
 * aparece uma vez em cada tamanho, inteiro na largura da janela. `each`: um por faixa.
 */
const ALWAYS: ReadonlyArray<{ what: string; sel: string; each?: true }> = [
  { what: 'o começo', sel: `button[aria-label="${DESK_COPY.startTitle}"]` },
  { what: 'o Play', sel: '[data-studio-play]' },
  { what: 'o fim', sel: `button[aria-label="${DESK_COPY.endTitle}"]` },
  { what: 'o LOOP', sel: 'button[aria-label="Loop"]' },
  { what: 'o CLICK', sel: 'button[aria-label="Click"]' },
  { what: 'a posição', sel: '[data-display-position]' },
  { what: 'o tempo', sel: '[data-display-time]' },
  { what: 'o BPM', sel: '[data-display-bpm]' },
  { what: 'o compasso', sel: '[data-display-meter]' },
  { what: 'o TOM', sel: '[data-key-button]' },
  { what: 'o master', sel: '[data-studio-master] [role="slider"]' },
  { what: 'o valor do master', sel: '[data-master-value]' },
  { what: 'o estado da gravação', sel: '[data-save-state]' },
  { what: 'o botão de levar', sel: '[data-send-button]' },
  { what: 'o zoom na largura', sel: `input[aria-label="${DESK_COPY.zoom}"]` },
  { what: 'a altura das faixas', sel: `input[aria-label="${DESK_COPY.height}"]` },
  { what: 'o CABER', sel: '[data-lens-fit]' },
  { what: 'o SEGUIR', sel: '[data-lens-follow]' },
  { what: 'a voz guia', sel: '[data-tool-button="guia"]' },
  { what: 'o BPM e click', sel: '[data-tool-button="bpm"]' },
  { what: 'o baixar', sel: '[data-tool-button="baixar"]' },
  { what: 'o tirar mudo de todas', sel: `button[aria-label="${DESK_COPY.clearMute}"]` },
  { what: 'o tirar solo de todas', sel: `button[aria-label="${DESK_COPY.clearSolo}"]` },
  { what: 'o marcar seções', sel: `button[aria-label="${DESK_COPY.addSection}"]` },
  { what: 'o mudo', sel: `[data-track-header] button[title="${DESK_COPY.muteTitle}"]`, each: true },
  { what: 'o solo', sel: `[data-track-header] button[title="${DESK_COPY.soloTitle}"]`, each: true },
  { what: 'o volume', sel: `[data-track-header] [role="slider"][title="${DESK_COPY.volumeTitle}"]`, each: true },
  { what: 'o valor do volume', sel: '[data-track-value]', each: true },
  { what: 'o pan', sel: `[data-track-header] [role="slider"][title="${DESK_COPY.panTitle}"]`, each: true },
  { what: 'o baixar da faixa', sel: '[data-track-download]', each: true },
]

function missingControls(): Failure[] {
  const lanes = document.querySelectorAll('[data-studio-track]').length
  const desk = '[data-separation-studio]'
  return ALWAYS.flatMap(({ what, sel, each }): Failure[] => {
    const seen = [...document.querySelectorAll(sel)].filter((el) => {
      const r = el.getBoundingClientRect()
      return shown(el) && getComputedStyle(el).visibility !== 'hidden' && r.width > 0 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5
    }).length
    const want = each ? lanes : 1
    return seen === want ? [] : [{ kind: 'estrutura', selector: desk, text: '', detail: `${what}: ${seen} à vista, esperado ${want}` }]
  })
}

/**
 * O que as regras do texto não veem: as partes na ordem, sem uma em cima da outra e sem passar do fim da
 * janela; uma faixa inteira à vista embaixo da régua; o cabeçalho de cada faixa dentro da faixa dele; e o
 * painel, as janelas e o balão inteiros na tela, com o corpo do painel rolando num espaço que serve.
 */
export function separacaoStructure(): Failure[] {
  const out: Failure[] = []
  const add = (el: Element, detail: string) => out.push({ kind: 'estrutura', selector: describe(el), text: '', detail })
  const { innerWidth: w, innerHeight: h } = window
  out.push(...missingControls())

  let bottom = 0
  for (const el of BANDS.flatMap((sel) => [...document.querySelectorAll(sel)].filter(shown))) {
    const r = el.getBoundingClientRect()
    if (r.top < bottom - 0.5) add(el, `começa em ${px(r.top)}, antes do fim da parte de cima (${px(bottom)})`)
    if (r.bottom > h + 0.5) add(el, `termina em ${px(r.bottom)}, fora da janela de ${h}px`)
    bottom = r.bottom
  }

  const scroll = document.querySelector<HTMLElement>('[data-studio-scroll]')
  const ruler = document.querySelector('[data-studio-sections]')
  const lane = document.querySelector('[data-studio-track]')
  if (!scroll || !ruler || !lane) return [...out, { kind: 'estrutura', selector: '[data-separation-studio]', text: '', detail: 'a mesa não tem a área das faixas, a linha das seções ou nenhuma faixa' }]
  const room = scroll.getBoundingClientRect().top + scroll.clientHeight - ruler.getBoundingClientRect().bottom
  const need = lane.getBoundingClientRect().height
  if (room < need - 0.5) add(scroll, `sobram ${px(room)} pras faixas, e uma tem ${px(need)}: nenhuma aparece inteira`)

  for (const head of document.querySelectorAll('[data-track-header]')) {
    const box = head.getBoundingClientRect()
    for (const el of head.querySelectorAll('[data-fit-text], [data-track-value], [role="slider"], button > span')) {
      if (!shown(el)) continue
      const r = el.getBoundingClientRect()
      if (r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5 || r.left < box.left - 0.5 || r.right > box.right + 0.5) {
        add(el, `sai do cabeçalho da faixa: ${px(r.top - box.top)} de cima, ${px(box.bottom - r.bottom)} de baixo, ${px(r.left - box.left)} da esquerda, ${px(box.right - r.right)} da direita`)
      }
    }
  }

  for (const el of document.querySelectorAll('[data-studio-tool], [role="dialog"]')) {
    const r = el.getBoundingClientRect()
    if (r.top < -0.5 || r.left < -0.5 || r.right > w + 0.5 || r.bottom > h + 0.5) add(el, `passa da janela de ${w}x${h}: de ${px(r.left)}, ${px(r.top)} a ${px(r.right)}, ${px(r.bottom)}`)
  }
  const body = document.querySelector('[data-panel-body]')
  if (body && body.clientHeight < 96) add(body, `o corpo do painel tem só ${body.clientHeight}px pra rolar (mínimo 96px)`)
  return out
}
