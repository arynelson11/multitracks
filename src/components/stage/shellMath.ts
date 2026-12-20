// Contas e textos da casca do palco, usados pela mesa e pelo palco de bolso. Puro: sem React e sem DOM.
import { OUTPUT_WARNING_TEXT, outputSummary } from '../../lib/outputPlan'
import type { OutputWarning } from '../../lib/outputPlan'
import { barSeconds, nearestBarLine, pulseSeconds } from '../../lib/songGrid'
import { gridHasPhase } from '../../lib/stageContracts'
import type { OutputPlan, SongGrid } from '../../lib/stageContracts'
import type { StagePulse } from './PlayButton'

/** Mais linhas de compasso que isso é grade quebrada: a onda fica sem as linhas. */
const MAX_BAR_LINES = 20000

/**
 * Linhas de compasso da música inteira, de 0:00 até o fim, pela grade com fase (as do primeiro "1"
 * pra trás também: a grade continua antes dele). Sem fase (só o BPM salvo) não se sabe onde cai o
 * "1": sem linhas.
 */
export function barLinesOf(grid: SongGrid | null, duration: number): number[] | null {
  if (!grid || !gridHasPhase(grid) || !(duration > 0) || !Number.isFinite(grid.firstDownbeat)) return null
  const bar = barSeconds(grid)
  if (!Number.isFinite(bar) || bar <= 0 || duration / bar > MAX_BAR_LINES) return null
  const near = nearestBarLine(0, grid)
  const first = near < 0 ? near + bar : near
  const lines: number[] = []
  for (let k = 0; first + k * bar <= duration; k++) lines.push(first + k * bar)
  return lines
}

/** Pulso do anel do Play: só com a grade com fase (é ela que sabe onde cai cada pulso). */
export function pulseOf(grid: SongGrid | null): StagePulse | null {
  if (!grid || !gridHasPhase(grid)) return null
  const seconds = pulseSeconds(grid)
  return Number.isFinite(seconds) && seconds > 0 && Number.isFinite(grid.firstDownbeat) ? { seconds, firstDownbeat: grid.firstDownbeat } : null
}

/**
 * Texto do aviso de saída no palco (Ruling T6-2): o do plano, o mesmo das Configurações
 * (`OUTPUT_WARNING_TEXT`), sem conta própria pelos campos. Na placa com menos de 4 canais o texto
 * ganha o resumo de como as saídas ficaram (onde o Click está saindo agora).
 */
export function outputAlertText(warning: OutputWarning | null, plan: OutputPlan): string | null {
  if (warning === null) return null
  const text = OUTPUT_WARNING_TEXT[warning]
  return warning === 'poucos-canais' ? `${text} Agora: ${outputSummary(plan)}.` : text
}
