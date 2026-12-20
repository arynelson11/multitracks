// Textos da mesa da Separação (plano de 2026-12-20). Os das ferramentas ficam no toolsCopy.ts.
import { dbText } from '../../../lib/faderScale'

/** O ganho em dB com vírgula e sem a unidade: "0,0", "−6,0", "−∞". */
export const dbLabel = (gain: number): string => dbText(gain).replace(' dB', '').replace('.', ',')

export const DESK_COPY = {
  screen: 'Separação aberta',
  back: 'SEPARAÇÕES',
  backTitle: 'Voltar para Minhas separações',

  saved: 'Salvo',
  savedTitle: 'Tudo salvo em Minhas separações. Toque para gravar de novo.',
  saving: 'Salvando',
  savingTitle: 'Gravando em Minhas separações',
  saveFailed: 'Não salvou, tentar de novo',

  transport: 'Transporte',
  start: 'COMEÇO',
  startTitle: 'Voltar ao começo (Enter)',
  end: 'FIM',
  endTitle: 'Ir para o fim (End)',
  play: 'Tocar',
  pause: 'Pausar',
  playTitle: 'Tocar ou pausar (Espaço)',
  waiting: 'Carregando o áudio. A música começa sozinha.',
  loop: 'LOOP',
  loopTitle: 'Repetir o trecho marcado na régua (C)',
  click: 'CLICK',
  clickTitle: 'Ligar e desligar o click (K)',
  clickMade: (bpm: string) => `Click criado no tempo da música: ${bpm} BPM.`,
  clickNeedsBpm: 'Diga o BPM da música e o click nasce no tempo dela.',

  display: 'Visor',
  position: 'POSIÇÃO',
  time: 'TEMPO',
  noSection: 'SEM SEÇÃO',
  bpm: 'BPM',
  bpmTitle: 'Abrir BPM e click',
  key: 'TOM',
  keyTitle: 'Trocar o tom',

  master: 'MASTER',
  masterVolume: 'Volume master',
  send: 'LEVAR PRO MULTITRACKS',
  sendShort: 'LEVAR',
  sendTitle: 'Levar esta música pro repertório do Multitracks',
  sent: 'NO REPERTÓRIO',
  sentShort: 'NO PALCO',
  sentTitle: 'Já está no repertório do Multitracks',

  lenses: 'Zoom e rolagem',
  zoom: 'Zoom na largura',
  zoomTitle: 'Zoom na largura (+ e -)',
  height: 'Altura das faixas',
  fit: 'CABER',
  fitTitle: 'Mostrar a música inteira (Z)',
  follow: 'SEGUIR',
  followTitle: 'A tela acompanha a agulha enquanto toca',

  tools: 'Ferramentas',
  guide: 'VOZ GUIA',
  guideShort: 'GUIA',
  guideLocked: 'Voz guia disponível nos planos pagos',
  bpmTool: 'BPM E CLICK',
  bpmToolShort: 'BPM',
  download: 'BAIXAR',
  downloadLocked: 'Download disponível nos planos pagos',

  tracks: 'Faixas da música',
  count: (n: number) => (n === 1 ? '1 faixa' : `${n} faixas`),
  clearMute: 'Tirar o mudo de todas',
  clearSolo: 'Tirar o solo de todas',
  sections: 'Seções',
  addSection: 'Marcar seções',
  dynamics: 'Dinâmicas',
  dynamicTitle: (name: string) => `${name}: toque para ir, arraste para mudar o tempo`,
  goSection: (name: string) => `Ir para ${name}`,
  moveSection: (name: string) => `Arraste para mover o começo de ${name}`,
  cycleStrip: 'Arraste aqui em cima para marcar o trecho do loop',
  cycle: 'Trecho do loop: clique liga e desliga, arraste leva para outro lugar',
  cycleEdge: 'Arraste para mudar o tamanho do trecho',

  pick: (name: string) => `Escolher a faixa ${name}`,
  volume: (name: string) => `Volume, ${name}`,
  volumeTitle: 'Arraste para ajustar. Dois cliques voltam para 0 dB.',
  pan: (name: string) => `Pan, ${name}`,
  panTitle: 'Pan: arraste para cima ou para baixo. Dois cliques centralizam.',
  mute: (name: string) => `Mudo, ${name}`,
  muteTitle: 'Mudo (M)',
  solo: (name: string) => `Solo, ${name}`,
  soloTitle: 'Solo: ouvir só esta (S)',
  downloadTrack: (name: string) => `Baixar ${name}`,
  downloading: (name: string) => `Baixando ${name}`,

  queued: 'Na fila',
  loading: 'Carregando',
  failed: 'Esta faixa não carregou.',
  retry: 'Tentar de novo',
} as const

/** As teclas no rodapé do computador. */
export const DESK_KEYS: ReadonlyArray<{ keys: readonly string[]; does: string }> = [
  { keys: ['Espaço'], does: 'toca e pausa' },
  { keys: ['C'], does: 'loop' },
  { keys: ['K'], does: 'click' },
  { keys: ['M', 'S'], does: 'mudo e solo da faixa escolhida' },
  { keys: ['Z'], does: 'música inteira' },
]
