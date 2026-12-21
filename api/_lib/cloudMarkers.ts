// As seções que vão junto na música salva na nuvem (coluna songs.markers), no formato do palco
// (src/types.ts, Marker). Vêm do app, então passam por aqui antes de gravar: só os campos
// conhecidos, com tamanho limitado, e no máximo MAX_MARKERS, em ordem de tempo.

export const MAX_MARKERS = 200
const MAX_TIME_S = 6 * 60 * 60

export type CloudMarker = { id: string; time: number; label: string; color?: string; lyrics?: string }

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.slice(0, max) : null

/** As seções válidas (vazio quando não veio nada que sirva). */
export function sanitizeMarkers(raw: unknown): CloudMarker[] {
  if (!Array.isArray(raw)) return []
  const out: CloudMarker[] = []
  for (const m of raw.slice(0, MAX_MARKERS)) {
    if (m == null || typeof m !== 'object') continue
    const r = m as Record<string, unknown>
    const time = Number(r.time)
    const label = text(r.label, 40)
    if (!Number.isFinite(time) || time < 0 || time > MAX_TIME_S || !label) continue
    const marker: CloudMarker = { id: text(r.id, 64) ?? `m${out.length + 1}`, time: Math.round(time * 1000) / 1000, label }
    const color = text(r.color, 16)
    if (color && /^#[0-9a-f]{3,8}$/i.test(color)) marker.color = color
    const lyrics = text(r.lyrics, 4000)
    if (lyrics) marker.lyrics = lyrics
    out.push(marker)
  }
  return out.sort((a, b) => a.time - b.time)
}
