// A regra dos nomes e dos slides do Holyrics (desenho 2026-11-28). Puro: sem React.
// - O título da letra vale só igual, depois de normalizar (na dúvida, não abre letra errada).
// - O tipo da seção sai do nome do Playback Studio ou da descrição do slide do Holyrics, por uma
//   tabela português/inglês, sem acento, sem caixa e sem o número do fim ("Verso 2" = "Verso").
// - O slide de cada seção: com descrição, a N-ésima seção vai pro N-ésimo bloco com a descrição
//   equivalente; sem descrição nenhuma (letra importada do catálogo, medido no Holyrics 2.30),
//   pelos blocos de texto repetido (Ruling holyrics-sem-descricao do coordenador).

export type SectionKind = 'intro' | 'verso' | 'pre' | 'refrao' | 'ponte' | 'final'

/** Slide da apresentação atual do Holyrics: `index` começa em 0 (o `number` dele menos 1). */
export interface HolyricsSlide { index: number; description: string | null; text?: string }

/** Descrição de slide do Holyrics (GetSlideDescriptions): o nome e os nomes alternativos. */
export interface HolyricsDescription { name: string; aliases?: readonly string[] }

/** Sem acento, sem caixa, sem pontuação e com espaços únicos. */
export function normalizeTitle(s: string): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** A id da primeira letra com o título igual ao nome da música, depois de normalizar; nulo sem igual. */
export function pickLyricsId(results: readonly { id: string; title: string }[], songName: string): string | null {
  const want = normalizeTitle(songName)
  if (!want) return null
  const hit = results.find((r) => r && typeof r.title === 'string' && normalizeTitle(r.title) === want)
  return hit && (typeof hit.id === 'string' || typeof hit.id === 'number') ? String(hit.id) : null
}

const TABLE: Record<string, SectionKind> = {
  intro: 'intro',
  verso: 'verso', verse: 'verso', estrofe: 'verso',
  pre: 'pre', 'pre chorus': 'pre', 'pre refrao': 'pre', prechorus: 'pre',
  refrao: 'refrao', chorus: 'refrao', coro: 'refrao',
  ponte: 'ponte', bridge: 'ponte',
  final: 'final', ending: 'final', outro: 'final',
}

/** Nome normalizado sem o número do fim ("Pré-refrão 2" vira "pre refrao"). */
const baseName = (s: string) => normalizeTitle(s).replace(/\s*\d+$/, '')

/** Tipo da seção pelo nome (ou por uma das aliases do Holyrics); nulo fora da tabela. */
export function sectionKindOf(name: string, aliases?: readonly string[]): SectionKind | null {
  for (const n of [name, ...(aliases ?? [])]) {
    if (typeof n !== 'string') continue
    const kind = TABLE[baseName(n)]
    if (kind) return kind
  }
  return null
}

/** Tipo de um slide pela descrição dele; a descrição cadastrada no Holyrics traz as aliases. */
function slideKind(slide: HolyricsSlide, descriptions?: readonly HolyricsDescription[]): SectionKind | null {
  const d = slide.description
  if (typeof d !== 'string' || !normalizeTitle(d)) return null
  const entry = descriptions?.find((x) => x && typeof x.name === 'string' && baseName(x.name) === baseName(d))
  return entry ? sectionKindOf(entry.name, entry.aliases) ?? sectionKindOf(d) : sectionKindOf(d)
}

const inOrder = (slides: readonly HolyricsSlide[]) => [...slides].sort((a, b) => a.index - b.index)

/**
 * Começo do `occurrence`-ésimo bloco (slides seguidos com a mesma descrição, do tipo `kind`) ou,
 * sem ele, do primeiro; sem nenhum, nulo. `occurrence` começa em 1. A descrição que muda dentro
 * do mesmo tipo ("Verse 1", "Verse 2") começa outro bloco.
 */
export function slideForSection(
  slides: readonly HolyricsSlide[], kind: SectionKind, occurrence: number, descriptions?: readonly HolyricsDescription[],
): number | null {
  const starts: number[] = []
  let prev: string | null = null
  for (const s of inOrder(slides)) {
    const same = slideKind(s, descriptions) === kind
    const desc = same ? normalizeTitle(s.description ?? '') : null
    if (same && desc !== prev) starts.push(s.index)
    prev = desc
  }
  if (starts.length === 0) return null
  return starts[occurrence - 1] ?? starts[0]
}

/** Nome da descrição do Holyrics equivalente ao tipo (pro ActionGoToSlideDescription); nulo sem nenhuma. */
export function descriptionNameFor(kind: SectionKind, descriptions?: readonly HolyricsDescription[]): string | null {
  const hit = descriptions?.find((d) => d && typeof d.name === 'string' && sectionKindOf(d.name, d.aliases) === kind)
  return hit ? hit.name : null
}

/**
 * Sem descrição nenhuma: tira o 1º slide quando ele começa com o título e os vazios do fim; slide
 * "repetido" é o de texto (normalizado, não vazio) que aparece em 2 ou mais slides. Repetidos
 * seguidos formam um bloco de refrão; os outros seguidos, um bloco "outro". Seguindo as seções
 * em ordem: Refrão vai pro próximo bloco de refrão; Verso, Pré e Ponte, pro próximo bloco
 * "outro" só se ele vier antes do próximo refrão; Intro, pro título; Final, nada. Na dúvida (sem
 * bloco de refrão, sem Refrão na música ou mais Refrão que bloco), nenhuma seção manda nada.
 */
function byRepeatedText(slides: readonly HolyricsSlide[], kinds: readonly (SectionKind | null)[], title: string): (number | null)[] {
  const none = kinds.map(() => null)
  const text = (s: HolyricsSlide) => normalizeTitle(s.text ?? '')
  let list = inOrder(slides)
  const want = normalizeTitle(title)
  let titleSlide: number | null = null
  if (list.length > 0 && want && text(list[0]).startsWith(want)) {
    titleSlide = list[0].index
    list = list.slice(1)
  }
  while (list.length > 0 && text(list[list.length - 1]) === '') list = list.slice(0, -1)
  const counts = new Map<string, number>()
  for (const s of list) {
    const t = text(s)
    if (t) counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  const blocks: { kind: 'refrao' | 'outro'; start: number }[] = []
  for (const s of list) {
    const t = text(s)
    const kind = t && (counts.get(t) ?? 0) >= 2 ? 'refrao' : 'outro'
    if (blocks.length === 0 || blocks[blocks.length - 1].kind !== kind) blocks.push({ kind, start: s.index })
  }
  const chorusBlocks = blocks.filter((b) => b.kind === 'refrao').length
  const choruses = kinds.filter((k) => k === 'refrao').length
  if (chorusBlocks === 0 || choruses === 0 || choruses > chorusBlocks) return none
  let cursor = 0
  return kinds.map((kind) => {
    if (kind === 'intro') return titleSlide
    if (kind === null || kind === 'final') return null
    if (kind === 'refrao') {
      const j = blocks.findIndex((b, i) => i >= cursor && b.kind === 'refrao')
      if (j < 0) return null
      cursor = j + 1
      return blocks[j].start
    }
    if (cursor < blocks.length && blocks[cursor].kind === 'outro') return blocks[cursor++].start
    return null
  })
}

/**
 * O slide de cada seção da música, na ordem das seções (nulo = essa seção não manda nada). Com
 * algum slide de descrição equivalente, a N-ésima seção de um tipo vai pelo `slideForSection`;
 * sem nenhum, pelos blocos de texto repetido.
 */
export function slidesForSections(
  slides: readonly HolyricsSlide[], sectionNames: readonly string[], title: string, descriptions?: readonly HolyricsDescription[],
): (number | null)[] {
  const kinds = sectionNames.map((n) => sectionKindOf(n))
  if (!slides.some((s) => slideKind(s, descriptions) !== null)) return byRepeatedText(slides, kinds, title)
  const seen = new Map<SectionKind, number>()
  return kinds.map((kind) => {
    if (!kind) return null
    const n = (seen.get(kind) ?? 0) + 1
    seen.set(kind, n)
    return slideForSection(slides, kind, n, descriptions)
  })
}
