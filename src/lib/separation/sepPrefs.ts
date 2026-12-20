// O que a tela da Separação guarda no aparelho, por separação (plano de 2026-12-20): o compasso, o
// "Mover o 1" e o ajuste fino do click, que antes se perdiam ao reabrir; se o BPM 120 foi escolhido de
// propósito (na separação, "120" quer dizer sem valor); e quais click, voz guia e seções foram pro
// Multitracks, pra oferecer a atualização só quando eles mudarem aqui.
import { SEPARATOR_METERS, type SeparatorMeter } from './separatorClick'

/**
 * O que foi pro repertório: o click e a voz guia, pelo arquivo de cada um (nulo: a música foi sem ele), e
 * as seções (`sectionsKey`; vazio: foi sem nenhuma).
 */
export interface TakenParts { click: string | null; guide: string | null; sections: string }
export interface SepPrefs { meter: SeparatorMeter; shift: number; offsetMs: number; bpmChosen: boolean; taken: TakenParts | null }

export const DEFAULT_SEP_PREFS: SepPrefs = { meter: '4/4', shift: 0, offsetMs: 0, bpmChosen: false, taken: null }
export const sepPrefsKey = (id: string): string => `ps-separacao:${id}`

const whole = (v: unknown, limit: number): number => (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= limit ? v : 0)
const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)

/** Sempre algo usável: registro ausente, estragado ou de outra versão cai no padrão, campo por campo. */
export function readSepPrefs(id: string | null): SepPrefs {
  if (!id) return DEFAULT_SEP_PREFS
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(sepPrefsKey(id)) ?? 'null')
    if (!raw || typeof raw !== 'object') return DEFAULT_SEP_PREFS
    const r = raw as Record<string, unknown>
    const taken = r.taken && typeof r.taken === 'object' ? (r.taken as Record<string, unknown>) : null
    return {
      meter: SEPARATOR_METERS.find((m) => m === r.meter) ?? DEFAULT_SEP_PREFS.meter,
      shift: whole(r.shift, 64),
      offsetMs: whole(r.offsetMs, 500),
      bpmChosen: r.bpmChosen === true,
      taken: taken ? { click: textOrNull(taken.click), guide: textOrNull(taken.guide), sections: textOrNull(taken.sections) ?? '' } : null,
    }
  } catch {
    return DEFAULT_SEP_PREFS
  }
}

export function writeSepPrefs(id: string | null, patch: Partial<SepPrefs>): void {
  if (!id) return
  try {
    localStorage.setItem(sepPrefsKey(id), JSON.stringify({ ...readSepPrefs(id), ...patch }))
  } catch {
    // Armazenamento cheio ou bloqueado: vale só nesta sessão.
  }
}

/** A separação foi apagada: nada dela fica no aparelho. */
export function dropSepPrefs(id: string): void {
  try { localStorage.removeItem(sepPrefsKey(id)) } catch { /* sem armazenamento, nada a tirar */ }
}
