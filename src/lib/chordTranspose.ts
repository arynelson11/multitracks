// A cifra acompanha o TOM do app (v1.4.31): transpõe os acordes do texto colado ("acordes em cima
// da letra", o jeito do Cifra Club) sem mexer na letra, na tablatura nem no resto. Puro: sem React.
//
// Linha de acordes: todas as palavras são acordes (ou os sinais soltos |, (, ), x2, / e -), com um
// rótulo entre colchetes opcional no começo ("[Intro] E  B  C#m  A"). Qualquer outra linha fica como
// está. Cada acorde fica na coluna em que estava sempre que der, com pelo menos 1 espaço entre eles.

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
const CHORD = /^(\(*)([A-G])([#b]?)((?:maj|min|dim|aug|sus|add|alt|[mM°º+\-#b\d()]|\/(?=[#b]?\d))*)(?:\/([A-G])([#b]?))?(\)*)$/
// Os sinais que podem aparecer soltos numa linha de acordes.
const LOOSE = /^(?:[|/()-]+|\(?(?:\d+[xX]|[xX]\d+)\)?)$/
// Rótulo no começo da linha, com espaço dentro ("[Primeira Parte]").
const LABEL = /^\s*\[[^\]\n]*\]/
// Tablatura: a letra da corda seguida de "|" ("E|---0---|", "e|-----").
const TAB = /^\s*[A-Ga-g][#b]?\|/
// A linha "Tom: X" do topo da cifra (o Cifra Club põe): o tom é a nota, com "m" se for menor.
const KEY_LINE = /^(\s*[Tt][Oo][Mm]\s*:\s*)([A-G])([#b]?)(m?)(?![A-Za-z0-9#])/

function transposeChord(token: string, semitones: number, preferFlats: boolean): string {
  const m = CHORD.exec(token)
  if (!m) return token
  const [, open, root, acc, quality, bass, bassAcc, close] = m
  const newRoot = noteName(semitoneOf(root, acc) + semitones, preferFlats)
  const newBass = bass ? `/${noteName(semitoneOf(bass, bassAcc) + semitones, preferFlats)}` : ''
  return `${open}${newRoot}${quality}${newBass}${close}`
}

interface Token { start: number; end: number; text: string; chord: boolean }

/** As palavras da linha se ela for de acordes; nulo se não for (letra, tablatura, texto). */
function chordLineTokens(line: string): Token[] | null {
  if (TAB.test(line)) return null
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
      const key = KEY_LINE.exec(line)
      if (key) {
        const [whole, prefix, root, acc, minor] = key
        return `${prefix}${noteName(semitoneOf(root, acc) + shift, preferFlats)}${minor}${line.slice(whole.length)}${cr}`
      }
      const tokens = chordLineTokens(line)
      return (tokens ? transposeChordLine(line, tokens, shift, preferFlats) : line) + cr
    })
    .join('\n')
}

/** O tom da linha "Tom: X" da cifra ("E", "C#m", "Bb"); nulo sem a linha ou com um tom que não dá pra ler. */
export function chordSheetKey(text: string): string | null {
  for (const line of (text ?? '').split('\n')) {
    const m = KEY_LINE.exec(line)
    if (m) return `${m[2]}${m[3]}${m[4]}`
  }
  return null
}
