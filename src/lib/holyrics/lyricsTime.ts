// A letra no tempo do playback (desenho, seção "A letra no tempo do playback", pedido do dono em
// 2026-11-29). A fonte é a letra sincronizada da música (o `lyricsSynced`, LRC, a mesma da tela de
// Letra): cada frase vai pro slide do Holyrics que tem ela. Puro: sem React.
import { normalizeTitle, type HolyricsSlide } from './match'

export interface LrcLine { time: number; text: string }

/** Uma frase com texto e os slides que têm ela (em ordem; vazio = a frase não muda o slide). */
export interface TimedLine { time: number; slides: number[] }

/** As frases da música casadas com os slides: quantas acharam slide entre as que têm texto. */
export interface TimePlan { lines: TimedLine[]; matched: number; total: number }

/** O modo pelo tempo vale com pelo menos esta parte das frases casada; senão, o modo pelas seções. */
export const TIME_MODE_MIN_COVERAGE = 0.6

const LRC_TAG = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g

/** LRC ([mm:ss.xx] texto) em frases com tempo, em ordem; aceita várias marcas na linha e ignora o cabeçalho. */
export function parseLrc(lrc: string): LrcLine[] {
  const out: LrcLine[] = []
  for (const raw of String(lrc ?? '').split('\n')) {
    const stamps = [...raw.matchAll(LRC_TAG)]
    if (stamps.length === 0) continue
    const text = raw.replace(LRC_TAG, '').trim()
    for (const m of stamps) {
      const frac = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) / 1000 : 0
      out.push({ time: parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + frac, text })
    }
  }
  return out.sort((a, b) => a.time - b.time)
}

// Boa sobreposição: pelo menos 3 palavras e 3/4 delas no slide (a grafia da LRC e a do Holyrics podem
// diferir numa palavra). A frase contida no slide, em palavras inteiras, sempre vale mais.
const OVERLAP_MIN_WORDS = 3
const OVERLAP_MIN_RATIO = 0.75

function score(line: string, lineWords: Set<string>, slide: string, slideWords: Set<string>): number {
  if (` ${slide} `.includes(` ${line} `)) return 2
  if (lineWords.size < OVERLAP_MIN_WORDS) return 0
  let hit = 0
  for (const w of lineWords) if (slideWords.has(w)) hit++
  const ratio = hit / lineWords.size
  return ratio >= OVERLAP_MIN_RATIO ? ratio : 0
}

const wordsOf = (s: string) => new Set(s.split(' ').filter(Boolean))

/**
 * Casa cada frase com texto com os slides de maior nota (a frase contida, ou a boa sobreposição de
 * palavras); empatados, ficam todos (o refrão repetido). O slide do título (o 1º, começando com o
 * título) e os vazios ficam de fora.
 */
export function timePlanFor(lines: readonly LrcLine[], slides: readonly HolyricsSlide[], title: string): TimePlan {
  const ordered = [...slides].sort((a, b) => a.index - b.index)
  const want = normalizeTitle(title)
  const usable = ordered
    .filter((s, i) => !(i === 0 && want && normalizeTitle(s.text ?? '').startsWith(want)))
    .map((s) => ({ index: s.index, text: normalizeTitle(s.text ?? '') }))
    .filter((s) => s.text !== '')
    .map((s) => ({ ...s, words: wordsOf(s.text) }))
  const out: TimedLine[] = []
  let matched = 0
  for (const l of lines) {
    const text = normalizeTitle(l.text)
    if (!text) continue
    const words = wordsOf(text)
    let best = 0
    let found: number[] = []
    for (const s of usable) {
      const sc = score(text, words, s.text, s.words)
      if (sc > best) { best = sc; found = [s.index] } else if (sc > 0 && sc === best) found.push(s.index)
    }
    if (found.length > 0) matched++
    out.push({ time: l.time, slides: found })
  }
  return { lines: out, matched, total: out.length }
}

export function timeModeOn(plan: TimePlan): boolean {
  return plan.total > 0 && plan.matched / plan.total >= TIME_MODE_MIN_COVERAGE
}

/** Entre slides iguais, o primeiro a partir do último mandado; sem nenhum depois, o primeiro. */
export function pickSlide(candidates: readonly number[], last: number | null): number | null {
  if (candidates.length === 0) return null
  if (last == null) return candidates[0]
  return candidates.find((c) => c >= last) ?? candidates[0]
}

/**
 * A última frase com slide cujo tempo menos a antecedência já passou; -1 antes dela. Com `from`, o
 * começo da seção em que a música está, a frase de antes dele não conta: depois de um pulo ou LOOP,
 * a última frase da gravação antes da posição é da seção anterior (rodada 1 da v1.4.29). O gancho
 * passa o começo da seção menos 1 s, pra a 1ª frase com anacruse contar (rodada 2).
 */
export function lineAt(plan: TimePlan, pos: number, lead: number, from = Number.NEGATIVE_INFINITY): number {
  let at = -1
  for (let i = 0; i < plan.lines.length && plan.lines[i].time - lead <= pos; i++) {
    if (plan.lines[i].slides.length > 0 && plan.lines[i].time >= from) at = i
  }
  return at
}

/**
 * Pro teleprompter: a frase cantada agora (a última com tempo até `t`; nula antes da primeira e no
 * trecho sem letra, a marca sem texto) e a próxima com texto.
 */
export function lrcNow(lines: readonly LrcLine[], t: number): { current: string | null; next: string | null } {
  let at = -1
  for (let i = 0; i < lines.length && lines[i].time <= t; i++) at = i
  const current = at >= 0 && lines[at].text.trim() ? lines[at].text : null
  const next = lines.slice(at + 1).find((l) => l.text.trim())?.text ?? null
  return { current, next }
}
