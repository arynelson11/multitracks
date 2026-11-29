// A cifra acompanha o TOM do app (v1.4.31): transpõe os acordes do texto colado ("acordes em cima
// da letra", o jeito do Cifra Club) sem mexer na letra, na tablatura nem no resto. Puro: sem React.
//
// Linha de acordes: todas as palavras são acordes (ou os sinais soltos |, (, ), x2, / e -), com um
// rótulo entre colchetes opcional no começo ("[Intro] E  B  C#m  A"). Qualquer outra linha fica como
// está. Cada acorde fica na coluna em que estava sempre que der, com pelo menos 1 espaço entre eles.
import { parseKey } from './pitchRules'

const NOTE_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']

const mod12 = (n: number) => ((n % 12) + 12) % 12

/** Semitom da nota escrita ("C#" = 1, "Bb" = 10). */
const semitoneOf = (letter: string, accidental: string) =>
  mod12(NOTE_SEMITONE[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0))

const noteName = (semitone: number, preferFlats: boolean) => (preferFlats ? FLAT_NAMES : SHARP_NAMES)[mod12(semitone)]

// Acorde: parêntese de abrir opcional, a raiz com # ou b, a qualidade livre (m, 7, maj7, 7M, sus4,
// add9, dim, °, aug, +, (9), 4, 9 e combinações; a barra só quando vem um número, como em "7/9") e o
// baixo opcional (/ e a nota), com parêntese de fechar opcional.
// O "*" colado no fim ("B*", a nota de rodapé da cifra) fica junto com o parêntese de fechar.
const CHORD = /^(\(*)([A-G])([#b]?)((?:maj|min|dim|aug|sus|add|alt|[mM°º+\-#b\d()]|\/(?=[#b]?\d))*)(?:\/([A-G])([#b]?))?(\)*\**)$/
// Os sinais que podem aparecer soltos numa linha de acordes: barras e repetição (|, ||:, :||), (, ),
// /, -, *, x2 e N.C. (sem acorde; revisão da cifra, M3).
const LOOSE = /^(?:[|:/()*-]+|\(?(?:\d+[xX]|[xX]\d+)\)?|N\.?C\.?)$/
// Rótulo no começo da linha: entre colchetes, com espaço dentro ("[Primeira Parte]"), ou "Palavra:"
// ("Intro:", "Primeira Parte:"; M3).
const LABEL = /^\s*(?:\[[^\]\n]*\]|\p{L}[\p{L}\p{N} '-]{0,30}:(?=\s|$))/u
// "Afinação: E A D G B E" e afins: as cordas do violão, não acordes.
const NOT_CHORD_LABEL = /^\s*(?:afina[cç][aã]o|tuning)\b/i
// Tablatura: a letra da corda seguida de "|" ("E|---0---|", "e|-----").
const TAB = /^\s*[A-Ga-g][#b]?\|/
// A linha "Tom: X" do topo da cifra (o Cifra Club põe): o tom é a nota, com "m" (ou " menor") se for
// menor e " maior" opcional (revisão da cifra, M4).
const KEY_LINE = /^(\s*[Tt][Oo][Mm]\s*:\s*)([A-G])([#b]?)(m(?!aj)|\s+[Mm]enor|\s+[Mm]aior)?(?![A-Za-z0-9#])/
// Com capotraste: "(forma dos acordes no tom de G)" na linha do tom muda junto (M5).
const SHAPE_KEY = /([Nn]o\s+[Tt]om\s+de\s+)([A-G])([#b]?)(m?)(?![A-Za-z0-9#])/

/** O sustenido e o bemol de verdade (♯ e ♭) viram # e b (do mesmo tamanho: as colunas não mudam). */
const plainAccidentals = (line: string) => line.replace(/\u266f/g, '#').replace(/\u266d/g, 'b')

/** O "m", " menor" ou " maior" da linha do tom: é menor? */
const keyIsMinor = (mode: string | undefined) => !!mode && (mode === 'm' || /enor$/.test(mode))

function transposeChord(token: string, semitones: number, preferFlats: boolean): string {
  const m = CHORD.exec(token)
  if (!m) return token
  const [, open, root, acc, quality, bass, bassAcc, close] = m
  const newRoot = noteName(semitoneOf(root, acc) + semitones, preferFlats)
  const newBass = bass ? `/${noteName(semitoneOf(bass, bassAcc) + semitones, preferFlats)}` : ''
  return `${open}${newRoot}${quality}${newBass}${close}`
}

interface Token { start: number; end: number; text: string; chord: boolean }

/** O tab vira espaços até a próxima coluna múltipla de 8 (o tab-size padrão do pre). */
function expandTabs(line: string): string {
  if (!line.includes('\t')) return line
  let out = ''
  for (const ch of line) out += ch === '\t' ? ' '.repeat(8 - (out.length % 8)) : ch
  return out
}

/** As palavras da linha se ela for de acordes; nulo se não for (letra, tablatura, texto). */
function chordLineTokens(line: string): Token[] | null {
  if (TAB.test(line) || NOT_CHORD_LABEL.test(line)) return null
  const tokens: Token[] = []
  let from = 0
  const label = LABEL.exec(line)
  if (label) {
    const start = label[0].length - label[0].trimStart().length
    tokens.push({ start, end: label[0].length, text: label[0].slice(start), chord: false })
    from = label[0].length
  }
  let chords = 0
  for (const m of line.slice(from).matchAll(/\S+/g)) {
    const text = m[0]
    const start = from + (m.index ?? 0)
    const chord = CHORD.test(text)
    if (!chord && !LOOSE.test(text)) return null
    if (chord) chords++
    tokens.push({ start, end: start + text.length, text, chord })
  }
  return chords > 0 ? tokens : null
}

function transposeChordLine(line: string, tokens: Token[], semitones: number, preferFlats: boolean): string {
  let out = ''
  let prevEnd = 0
  for (const tok of tokens) {
    const text = tok.chord ? transposeChord(tok.text, semitones, preferFlats) : tok.text
    // A coluna de antes; se o acorde de trás cresceu, logo depois dele, com pelo menos 1 espaço
    // (o rótulo colado no acorde, "[Intro]E", continua colado).
    const gap = tok.start > prevEnd ? 1 : 0
    const col = out.length === 0 ? tok.start : Math.max(tok.start, out.length + gap)
    out += ' '.repeat(Math.max(0, col - out.length)) + text
    prevEnd = tok.end
  }
  return out + line.slice(prevEnd)
}

/**
 * Transpõe os acordes da cifra `semitones` semitons, com bemol ou sustenido pelo `preferFlats`. A
 * linha "Tom: X" mostra o tom novo; letra, tablatura e o resto ficam iguais. Com 0 (ou ±12, ou
 * qualquer múltiplo de 12) devolve o texto igual.
 */
export function transposeChordSheet(text: string, semitones: number, preferFlats: boolean): string {
  const shift = Number.isFinite(semitones) ? mod12(Math.round(semitones)) : 0
  if (!text || shift === 0) return text
  return text
    .split('\n')
    .map((raw) => {
      const cr = raw.endsWith('\r') ? '\r' : ''
      const line = cr ? raw.slice(0, -1) : raw
      // ♯ e ♭ são lidos como # e b (M4); a linha que não é de acordes volta como estava.
      const plain = plainAccidentals(line)
      const key = KEY_LINE.exec(plain)
      if (key) {
        const [whole, prefix, root, acc, mode] = key
        const rest = plain.slice(whole.length).replace(SHAPE_KEY, (_w, before: string, r: string, a: string, m: string) =>
          `${before}${noteName(semitoneOf(r, a) + shift, preferFlats)}${m}`)
        return `${prefix}${noteName(semitoneOf(root, acc) + shift, preferFlats)}${mode ?? ''}${rest}${cr}`
      }
      // O tab vira espaço (parada de 8, a mesma do pre) antes de medir as colunas (M9c); a linha que
      // não é de acordes volta como estava, com o tab.
      const spaced = expandTabs(plain)
      const tokens = chordLineTokens(spaced)
      return (tokens ? transposeChordLine(spaced, tokens, shift, preferFlats) : line) + cr
    })
    .join('\n')
}

/** O tom da linha "Tom: X" da cifra ("E", "C#m", "Bb"); nulo sem a linha ou com um tom que não dá pra ler. */
export function chordSheetKey(text: string): string | null {
  for (const line of (text ?? '').split('\n')) {
    const m = KEY_LINE.exec(plainAccidentals(line))
    if (m) return `${m[2]}${m[3]}${keyIsMinor(m[4]) ? 'm' : ''}`
  }
  return null
}

// ── O tom da cifra e o tom do palco (v1.4.31) ──
// Tom de destino com bemol: F, Bb, Eb e Ab, e os menores Dm, Gm, Cm, Fm, Bbm e Ebm; os outros, com
// sustenido (pelo semitom da tônica). F# e C# maiores com sustenido, como o palco escreve os tons
// (KEY_NAMES) e como é o costume no louvor (Ruling cifra-sustenido).
const FLAT_MAJORS = new Set([5, 10, 3, 8])
const FLAT_MINORS = new Set([2, 7, 0, 5, 10, 3])

/** O tom de destino (tônica em semitom e se é menor) pede bemol? */
export function prefersFlats(semitone: number, minor: boolean): boolean {
  return (minor ? FLAT_MINORS : FLAT_MAJORS).has(mod12(semitone))
}

/** O nome do tom na cifra: "Bb", "E", "F#", "C#m", "Ebm" (bemol ou sustenido pela mesma regra dos acordes). */
export function chordKeyName(semitone: number, minor: boolean): string {
  return noteName(semitone, prefersFlats(semitone, minor)) + (minor ? 'm' : '')
}

/** Os tons do "A cifra está em" do editor: os 12 maiores e os 12 menores, de C a B. */
export const CHORD_SHEET_KEYS: readonly string[] = Object.freeze([
  ...Array.from({ length: 12 }, (_, s) => chordKeyName(s, false)),
  ...Array.from({ length: 12 }, (_, s) => chordKeyName(s, true)),
])

/** O tom em que a cifra está e quantos semitons ela anda até o tom do palco (a regra do chordSheetForStage). */
function stageShift(text: string, originalKey: string | null | undefined, pitch: number) {
  const stage = parseKey(originalKey)
  const sheet = parseKey(chordSheetKey(text)) ?? stage
  const turn = Number.isFinite(pitch) ? Math.round(pitch) : 0
  return { sheet, shift: mod12(stage && sheet ? stage.semitone + turn - sheet.semitone : turn) }
}

/**
 * O tom em que o palco mostra a cifra (o que a linha "Tom:" vai dizer), com o modo e o nome da cifra:
 * o "O palco toca em X" do editor. Nulo sem tom nenhum (sem a linha "Tom:" e sem o tom original).
 */
export function stageSheetKey(text: string, originalKey: string | null | undefined, pitch: number): string | null {
  const { sheet, shift } = stageShift(text ?? '', originalKey, pitch)
  return sheet ? chordKeyName(sheet.semitone + shift, sheet.minor) : null
}

/**
 * A cifra no tom que o palco toca agora. A cifra está no tom da linha "Tom: X" dela ou, sem a linha,
 * no tom original da música; o palco toca o original mais o TOM do app (`pitch`). Vale a tônica: o tom
 * que o app detecta não diz se é menor (`detectKey` devolve só a tônica, "C#") e o TOM do palco também
 * não, então a cifra em C#m numa música em C# já está no tom. O modo (menor ou maior) é o da cifra e só
 * decide o bemol ou o sustenido. Sem o tom original, segue só o TOM (a cifra no tom original). Com o
 * TOM em ORIG e a cifra no tom original, o texto volta igual.
 */
export function chordSheetForStage(text: string, originalKey: string | null | undefined, pitch: number): string {
  if (!text) return text
  const { sheet, shift } = stageShift(text, originalKey, pitch)
  if (shift === 0) return text
  const flats = sheet ? prefersFlats(sheet.semitone + shift, sheet.minor) : false
  return transposeChordSheet(text, shift, flats)
}

/**
 * O editor escolhe o tom em que a cifra está: troca o tom da linha "Tom:" (a primeira) ou, sem ela,
 * põe "Tom: X" no topo do texto.
 */
export function setChordSheetKey(text: string, key: string): string {
  const lines = (text ?? '').split('\n')
  const i = lines.findIndex((l) => KEY_LINE.test(plainAccidentals(l)))
  if (i < 0) return `Tom: ${key}\n${text ?? ''}`
  const plain = plainAccidentals(lines[i])
  const next = plain.replace(KEY_LINE, (_w, prefix: string) => `${prefix}${key}`)
  // O tom que já está lá (lido igual) não muda nada, nem o ♯ escrito.
  if (next !== plain) lines[i] = next
  return lines.join('\n')
}
