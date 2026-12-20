// Textos das ferramentas da separação (BPM e click, voz guia, publicar na nuvem), usadas no
// Separador de reserva e no painel SEPARAÇÃO do palco (Parte 3). As palavras são as de hoje; o que
// aparecia em caixa alta só pelo CSS vira caixa de frase. "Cues" virou "Marcações".

export const PAUSE_TO_USE = 'Pare a música pra usar'

// O que denuncia um motivo técnico (sep-2 M2): código HTTP, rede, servidor, banco ou inglês.
const TECHNICAL = /\bHTTP\b|\b[1-5]\d\d\b|fetch|network|server|failed|unable|error|exception|undefined|\bnull\b|json|token|timeout|abort|decode|cors|violates|policy|row-level|permission denied|supabase|replicate|\bthe\b|\bto\b|\bof\b|\bnot\b/i

/** O motivo do erro, se ele é uma frase pra quem usa; senão nulo (quem chama mostra a frase de reserva). */
export function friendlyReason(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim()
  if (!text || TECHNICAL.test(text)) return null
  return text
}

export const KEYS: readonly string[] = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export const BPM_COPY = {
  title: 'BPM',
  minus: 'Diminuir o BPM',
  plus: 'Aumentar o BPM',
  field: 'BPM',
  tap: 'Tap tempo',
  double: '2×',
  half: '½×',
  doubleLabel: 'Dobrar o BPM',
  halfLabel: 'Metade do BPM',
  detect: 'Detectar BPM da música',
  detecting: 'Analisando a música...',
  detectTitle: 'Mede o BPM exato na bateria da música',
  detectLocked: 'Detecção de BPM disponível nos planos pagos',
  meter: 'Compasso',
  accent: 'Acentuar tempo 1',
  moveOne: 'Mover o "1"',
  moveOneTitle: 'Use se o acento do click cair no tempo errado do compasso',
  moveOneBack: 'Mover o 1 um tempo pra trás',
  moveOneForward: 'Mover o 1 um tempo pra frente',
  sound: 'Som do click',
  subdivision: 'Subdivisão',
  generating: (type: string) => `Gerando click ${type}...`,
  generate: (type: string, meter: string, sub: string) => `Gerar click · ${type} ${meter} ${sub}`,
  note: 'O click é alinhado sozinho à bateria da música. Se precisar, ajuste fino no SYNC da barra.',
  noteWithSync: 'O click é alinhado sozinho à bateria da música. Se precisar, ajuste fino no SYNC.',
  sync: 'SYNC',
  syncTitle: 'Ajuste fino do click: < adianta, > atrasa (10 ms por toque)',
  syncOff: 'Gere o click no BPM pra usar o ajuste fino',
  syncEarlier: 'Adiantar o click 10 ms',
  syncLater: 'Atrasar o click 10 ms',
  clickError: 'Não deu pra gerar o click. Tenta de novo.',
  waitTrack: (name: string) => `Espere a faixa ${name} carregar pra medir o BPM.`,
  noTrack: 'Nenhuma faixa pra analisar.',
  detectError: 'Não deu pra analisar o áudio. Tenta de novo.',
} as const

export const VOICE_COPY = {
  title: 'Voz Guia',
  detect: 'Auto-detectar',
  detecting: 'Analisando...',
  detectTitle: 'IA analisa o áudio e detecta seções automaticamente',
  analyzing: 'Analisando estrutura do áudio...',
  analyzingDetail: 'Detectando mudanças de energia e seções',
  playingHint: 'Clique em uma seção para marcar o tempo atual',
  stoppedHint: 'Reproduza a música e clique para carimbar o tempo. Ou use Auto-Detectar.',
  tabs: 'Tipo de marcação',
  sections: 'Seções',
  dynamics: 'Dinâmicas',
  list: (n: number) => `Marcações (${n})`,
  cueTime: (label: string) => `Tempo de ${label}`,
  remove: (label: string) => `Tirar ${label}`,
  clear: 'Limpar todos',
  generate: 'Gerar canal de Voz Guia',
  update: 'Atualizar canal de Voz Guia',
  rendering: 'Gerando canal...',
  pending: 'Marcações novas ainda não estão no canal.',
  note: 'Vira um canal no mixer (igual ao Click). Edite os marcadores e clique de novo para atualizar.',
  needCues: 'Adicione marcadores de voz primeiro.',
  renderError: 'Erro ao gerar canal de voz guia.',
  waitTracks: 'Espere as faixas carregarem.',
  detectError: (why: string) => {
    const reason = friendlyReason(why)
    return reason ? `Não foi possível analisar a estrutura: ${reason}` : 'Não foi possível analisar a estrutura do áudio. Tente de novo.'
  },
} as const

export const CLOUD_COPY = {
  title: 'Publicar na Nuvem',
  intro: (n: number) => `Salvando projeto multi-faixa de ${n} canais na sua biblioteca.`,
  name: 'Música *',
  namePlaceholder: 'ex: Águas Purificadoras',
  artist: 'Artista',
  artistPlaceholder: 'ex: Hillsong',
  bpm: 'BPM (IA)',
  key: 'Tom',
  cover: 'Imagem de capa (opcional)',
  coverPick: 'Selecionar imagem...',
  global: 'Visibilidade global',
  globalHelp: 'Publicar na Plataforma para todos os usuários.',
  submit: 'Salvar & publicar',
  saving: 'Publicando...',
  done: 'Pronto!',
  progress: 'Publicando na nuvem',
  needName: 'Preencha o Nome da Música.',
  published: 'Sucesso! Música publicada na nuvem.',
  error: (why: string) => {
    const reason = friendlyReason(why)
    return reason ? `Erro ao salvar: ${reason}` : 'Não deu pra salvar agora. Confira a internet e tente de novo.'
  },
} as const

/** Baixar uma faixa que não chegou (a frase de hoje do Separador). */
export const DOWNLOAD_ERROR = 'Erro ao baixar a faixa. Tenta de novo.'

/** Abas da gaveta SEPARAÇÃO do palco. */
export type SeparationTab = 'faixas' | 'voz' | 'bpm'

export const PANEL_COPY = {
  title: 'Separação',
  close: 'Fechar a separação',
  closeTitle: 'Fechar (Esc)',
  tabs: 'Ferramentas da separação',
  tracks: 'Faixas',
  voice: 'Voz guia',
  bpm: 'BPM e click',
  loading: 'Carregando a separação',
  missing: 'Não deu pra ler esta separação em "Minhas separações".',
  format: 'Formato',
  formatLabel: 'Formato de download das faixas',
  download: 'Baixar',
  downloadTitle: (name: string, format: string) => `Baixar ${name} (${format.toUpperCase()})`,
  cloud: 'Salvar na nuvem',
  mine: 'Minhas separações',
} as const

// ───────── Tela da Separação (plano de 2026-12-20): as palavras do protótipo aprovado pelo dono ─────────

/** O decimal na tela leva vírgula ("68.01 BPM" vira "68,01 BPM"); o resto do texto não muda. */
export const withComma = (text: string): string => text.replace(/(\d)\.(\d)/g, '$1,$2')

export const TOOL_PANEL_COPY = { close: 'Fechar', closeTitle: 'Fechar (Esc)' } as const

export const DOWNLOAD_COPY = {
  title: 'Baixar as faixas',
  format: 'Formato',
  download: 'BAIXAR',
  downloading: 'BAIXANDO',
  downloadLabel: (name: string, format: string) => `Baixar ${name} em ${format.toUpperCase()}`,
  downloadingLabel: (name: string) => `Baixando ${name}`,
  locked: 'Download disponível nos planos pagos',
  note: 'Cada arquivo sai inteiro, como foi separado. O volume, o mudo e o solo desta tela não mudam o arquivo.',
  cloudNote: 'Para abrir em qualquer aparelho, guarde a música com todas as faixas na sua Biblioteca.',
  cloud: 'SALVAR NA NUVEM',
  cloudLocked: 'Salvar na nuvem disponível nos planos pagos',
  cloudTitle: 'Salvar na nuvem',
} as const

export const GUIDE_COPY = {
  title: 'Voz guia',
  detect: 'DETECTAR AS SEÇÕES',
  detecting: 'ANALISANDO A MÚSICA',
  hint: 'Ou toque a música e clique no nome da parte na hora em que ela entra. A marcação cai no tempo da agulha.',
  kind: 'Tipo de marcação',
  sections: 'SEÇÕES',
  dynamics: 'DINÂMICAS',
  showAll: (n: number) => `Mostrar todas (${n})`,
  showCommon: 'Mostrar só as mais usadas',
  list: (n: number) => `Marcações (${n})`,
  clear: 'Limpar todas',
  none: 'Nenhuma ainda.',
  goTo: (label: string) => `Ir para ${label}`,
  time: (label: string) => `Tempo de ${label}`,
  timeTitle: 'Digite o tempo, como 1:05',
  remove: (label: string) => `Tirar ${label}`,
  pending: 'Você mudou as marcações. Atualize para ouvir.',
  create: 'CRIAR A FAIXA DE VOZ GUIA',
  creating: 'CRIANDO A VOZ GUIA',
  update: 'ATUALIZAR A VOZ GUIA',
  updating: 'ATUALIZANDO A VOZ GUIA',
  locked: 'Voz guia disponível nos planos pagos',
} as const

export const CLICK_COPY = {
  title: 'BPM e click',
  tap: 'Bater o tempo',
  detect: 'DETECTAR O BPM DA MÚSICA',
  detecting: 'ANALISANDO A MÚSICA',
  tempoNote: (tempo: string) => `${tempo}. O BPM é medido na bateria da música.`,
  unknown: 'O BPM desta música ainda não foi medido. Detecte, bata o tempo ou digite o número.',
  needBpm: 'Diga o BPM antes de criar o click: detecte, bata o tempo ou digite o número.',
  accent: 'Acento no tempo 1',
  moveOne: 'Mover o “1”',
  moveOneBack: 'Um tempo para trás',
  moveOneForward: 'Um tempo para a frente',
  fine: 'Ajuste fino',
  note: 'O click nasce alinhado à bateria da música. Use o ajuste fino só se precisar.',
  create: 'CRIAR A FAIXA DE CLICK',
  creating: 'CRIANDO O CLICK',
  redo: 'REFAZER O CLICK',
  redoing: 'REFAZENDO O CLICK',
} as const

export const KEY_COPY = { title: 'Tom da música' } as const

/** O que mudou aqui desde que a música foi levada. `known` falso: não se sabe o que está lá. */
export interface ChangedChannels { click: boolean; guide: boolean; known: boolean }

const listed = (items: readonly string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}` : (items[0] ?? ''))
const quoted = (name: string): string | null => (name.trim() ? `“${name.trim()}”` : null)

/** A frase do que vai, com o que existe: "As 6 faixas, o click e a voz guia entram...". */
export function goingText(tracks: number, has: { click: boolean; guide: boolean }): string {
  const items = [tracks === 1 ? 'A faixa' : `As ${tracks} faixas`, ...(has.click ? ['o click'] : []), ...(has.guide ? ['a voz guia'] : [])]
  const verb = tracks === 1 && items.length === 1 ? 'entra' : 'entram'
  return `${listed(items)} ${verb} no repertório que está aberto no Multitracks, com o volume, o pan e o mudo como estão aqui.`
}

export const SEND_COPY = {
  ask: (name: string) => `Levar ${quoted(name) ?? 'esta música'} pro Multitracks?`,
  stays: 'A separação continua guardada nesta área.',
  no: 'AGORA NÃO',
  yes: 'LEVAR',
  pendingGuide: 'Você mudou as marcações, e a faixa de voz guia ainda está como antes.',
  waitClick: 'O click ainda está sendo feito. Já já dá pra levar.',
  waitGuide: 'A voz guia ainda está sendo feita. Já já dá pra levar.',
  saving: 'Guardando a separação',
  taking: (done: number, total: number) => `Levando as faixas: ${done} de ${total}`,
  takingLabel: 'Levando as faixas',
  opening: 'Colocando no repertório',
  cancel: 'CANCELAR',
  cancelling: 'CANCELANDO',
  failedTitle: 'Ainda não foi pro Multitracks',
  failed: 'Não deu pra levar agora. Confira a internet e tente de novo.',
  saveError: 'Não deu pra guardar a separação, e ela precisa estar guardada pra ir. Confira a internet e tente de novo.',
  retry: 'TENTAR DE NOVO',
  close: 'FECHAR',
  done: 'Pronto, está no repertório',
  doneText: (name: string) => `${quoted(name) ?? 'Esta música'} já pode ser tocada no Multitracks. O que você mudar aqui depois não mexe no que está lá.`,
  stay: 'CONTINUAR AQUI',
  open: 'ABRIR O MULTITRACKS',
  already: 'Esta música já está no repertório',
  alreadyText: (name: string) => `${quoted(name) ?? 'Ela'} já pode ser tocada no Multitracks. O que você mudar aqui não mexe no que está lá.`,
  changed: ({ click, guide, known }: ChangedChannels): string => {
    const both = click && guide
    const what = listed([...(click ? ['o click'] : []), ...(guide ? ['a voz guia'] : [])])
    if (!known) return `Se quiser, ${what} daqui ${both ? 'podem ir pro lugar dos que estão' : `pode ir pro lugar ${click ? 'do' : 'da'} que está`} no Multitracks, sem mexer no volume nem no resto.`
    const start = what.charAt(0).toUpperCase() + what.slice(1)
    return `${start} ${both ? 'mudaram' : 'mudou'} aqui depois que ela foi levada. Atualizar troca só ${both ? 'os dois' : click ? 'ele' : 'ela'} no Multitracks, sem mexer no volume nem no resto.`
  },
  update: 'ATUALIZAR NO MULTITRACKS',
  updating: 'Atualizando no Multitracks',
  updateFailedTitle: 'O Multitracks não foi atualizado',
  updateError: 'Não deu pra atualizar agora. Confira a internet e tente de novo.',
  updated: 'Pronto, o Multitracks vai usar a versão daqui',
// Com a VS tocando, o palco só troca na parada: a frase não pode dizer que já trocou.
  updatedText: ({ click, guide }: ChangedChannels) => `A música do repertório passa a tocar com ${listed([...(click ? ['o click'] : []), ...(guide ? ['a voz guia'] : [])])} daqui. Se ela estiver tocando agora, a troca entra quando parar.`,
} as const
