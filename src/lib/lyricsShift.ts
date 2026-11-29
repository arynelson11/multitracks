// O ajuste do tempo da letra sincronizada (pedido do dono, 2026-11-29): a LRC do LRCLIB é da
// gravação, e a multitrack pode começar antes ou depois. Desloca a letra inteira junto, sem mexer
// no texto nem nas tags de cabeçalho. Puro: sem React. A leitura da LRC continua a de
// `src/lib/holyrics/lyricsTime.ts` (o celular da banda, o teleprompter e o Holyrics leem dela).
import { parseLrc } from './holyrics/lyricsTime'

// A mesma marca de tempo que o leitor aceita: [mm:ss], [mm:ss.x], [mm:ss.xx], [mm:ss.xxx] ou com ":".
const TIME_TAG = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Segundos no formato da LRC, [mm:ss.xx], em centésimos. */
function lrcTag(seconds: number): string {
  const centis = Math.round(Math.max(0, seconds) * 100)
  return `[${pad2(Math.floor(centis / 6000))}:${pad2(Math.floor((centis % 6000) / 100))}.${pad2(centis % 100)}]`
}

/** Os segundos de uma marca [mm:ss.xx] (os grupos do TIME_TAG). */
function tagSeconds(mm: string, ss: string, frac: string | undefined): number {
  const f = frac ? parseInt(frac.padEnd(3, '0').slice(0, 3), 10) / 1000 : 0
  return parseInt(mm, 10) * 60 + parseInt(ss, 10) + f
}

/** A marca de tempo mais cedo da LRC, de qualquer linha (também a vazia e a de só "♪"); nula sem nenhuma. */
export function earliestLrcTime(lrc: string): number | null {
  let earliest: number | null = null
  for (const m of (lrc ?? '').matchAll(TIME_TAG)) {
    const t = tagSeconds(m[1], m[2], m[3])
    if (earliest == null || t < earliest) earliest = t
  }
  return earliest
}

/**
 * Soma `deltaS` a todos os tempos das linhas da LRC (também com várias marcas na mesma linha). O
 * texto e as tags de cabeçalho ([ar:], [ti:]...) ficam como estão; o tempo novo sai no formato
 * mm:ss.xx. O deslocamento que levaria alguma marca pra antes de 0:00 é recusado (nulo): antes o
 * tempo negativo virava 0 e juntava as frases em 0:00 (revisão da v1.4.30). Chegar a 0:00 exato pode.
 */
export function shiftLrc(lrc: string, deltaS: number): string | null {
  if (!lrc || !Number.isFinite(deltaS) || deltaS === 0) return lrc
  const earliest = earliestLrcTime(lrc)
  // Em milissegundos inteiros, pra 0,5 - 0,5 dar 0 e não um negativo de arredondamento.
  if (earliest != null && Math.round((earliest + deltaS) * 1000) < 0) return null
  return lrc.replace(TIME_TAG, (_tag, mm: string, ss: string, frac: string | undefined) => lrcTag(tagSeconds(mm, ss, frac) + deltaS))
}

/** O tempo da 1ª frase cantada (a 1ª linha com letra ou número, pulando as vazias e as de só "♪"); nulo sem nenhuma. */
export function firstSungTime(lrc: string): number | null {
  const hit = parseLrc(lrc ?? '').find((l) => /[\p{L}\p{N}]/u.test(l.text))
  return hit ? hit.time : null
}

/** O que a pessoa escreve no campo "1ª frase em": "0:11", "0:11,5", "11" ou "11,5" (vírgula ou ponto). Nulo se não der pra ler. */
export function parseTimeInput(raw: string): number | null {
  const m = /^(?:(\d+):)?(\d+)(?:[.,](\d+))?$/.exec(String(raw ?? '').trim())
  if (!m) return null
  const minutes = m[1] != null ? Number(m[1]) : 0
  const seconds = Number(m[2])
  if (m[1] != null && seconds >= 60) return null
  const fraction = m[3] ? Number(`0.${m[3]}`) : 0
  return minutes * 60 + seconds + fraction
}

/** O tempo no campo: m:ss, com a vírgula e os centésimos só quando houver (11,5 s vira "0:11,5"). */
export function formatTimeInput(seconds: number): string {
  const centis = Math.round(Math.max(0, seconds) * 100)
  const base = `${Math.floor(centis / 6000)}:${pad2(Math.floor((centis % 6000) / 100))}`
  const c = centis % 100
  return c ? `${base},${pad2(c).replace(/0+$/, '')}` : base
}
