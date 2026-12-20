// O que acontece no fim da música (AUTO, PARAR, FADE): as opções do seletor, iguais na mesa e no palco de bolso.
import type { StageGates, StageView } from '../../lib/stageContracts'
import type { SegmentedOption } from '../ui'

const END_MODES: SegmentedOption<StageView['endMode']>[] = [
  { value: 'continue', label: 'AUTO' },
  { value: 'stop', label: 'PARAR' },
  { value: 'fade-out', label: 'FADE' },
]
// No Livre o AUTO entre músicas é do pago (Ruling AUTO-livre): aparece desligado, com o selo do
// Livre, e o toque vai pro App, que pede a tela do repertório (com a música parada).
const END_MODES_LIVRE: SegmentedOption<StageView['endMode']>[] = [
  { value: 'continue', label: 'AUTO', badge: 'LIVRE', title: 'No Livre, passar sozinho pra próxima música é do Pro' },
  { value: 'stop', label: 'PARAR' },
  { value: 'fade-out', label: 'FADE' },
]

export const endModeOptions = (gates: StageGates): SegmentedOption<StageView['endMode']>[] => (gates.autoNext === false ? END_MODES_LIVRE : END_MODES)
