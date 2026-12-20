// Textos das ferramentas da tela da Separação: os painéis (baixar, voz guia, BPM e click), publicar na
// nuvem e a janela de levar pro Multitracks. "Cues" virou "Marcações".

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
  minus: 'Diminuir o BPM',
  plus: 'Aumentar o BPM',
  field: 'BPM',
  double: '2×',
  half: '½×',
  doubleLabel: 'Dobrar o BPM',
  halfLabel: 'Metade do BPM',
  detectLocked: 'Detecção de BPM disponível nos planos pagos',
  meter: 'Compasso',
  moveOneTitle: 'Use se o acento do click cair no tempo errado do compasso',
  sound: 'Som do click',
  subdivision: 'Subdivisão',
  syncEarlier: 'Adiantar o click 10 ms',
  syncLater: 'Atrasar o click 10 ms',
  clickError: 'Não deu pra gerar o click. Tenta de novo.',
  waitTrack: (name: string) => `Espere a faixa ${name} carregar pra medir o BPM.`,
  noTrack: 'Nenhuma faixa pra analisar.',
  detectError: 'Não deu pra analisar o áudio. Tenta de novo.',
} as const

export const VOICE_COPY = {
  needCues: 'Adicione marcadores de voz primeiro.',
  renderError: 'Erro ao gerar canal de voz guia.',
  waitTracks: 'Espere as faixas carregarem.',
  detectError: (why: string) => {
    const reason = friendlyReason(why)
    return reason ? `Não foi possível analisar a estrutura: ${reason}` : 'Não foi possível analisar a estrutura do áudio. Tente de novo.'
  },
} as const

export const CLOUD_COPY = {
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
export interface ChangedParts { click: boolean; guide: boolean; sections: boolean; known: boolean }

const listed = (items: readonly string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}` : (items[0] ?? ''))
const quoted = (name: string): string | null => (name.trim() ? `“${name.trim()}”` : null)
const partsText = (p: ChangedParts): string => listed([...(p.click ? ['o click'] : []), ...(p.guide ? ['a voz guia'] : []), ...(p.sections ? ['as seções'] : [])])
/** Com as seções no meio, o que não é trocado: o que a pessoa ajustou no EDITAR do palco. */
const keepsYours = (p: ChangedParts): string => (p.sections ? ' Se você já mexeu nas seções no palco, as de lá ficam.' : '')

/** A frase do que vai, com o que existe: "As 6 faixas, o click e a voz guia entram...". `sections`: quantas estão marcadas. */
export function goingText(tracks: number, has: { click: boolean; guide: boolean; sections: number }): string {
  const items = [tracks === 1 ? 'A faixa' : `As ${tracks} faixas`, ...(has.click ? ['o click'] : []), ...(has.guide ? ['a voz guia'] : [])]
  const verb = tracks === 1 && items.length === 1 ? 'entra' : 'entram'
  const sections = has.sections === 0 ? '' : has.sections === 1 ? ' A seção marcada vai junto.' : ` As ${has.sections} seções marcadas vão junto.`
  return `${listed(items)} ${verb} no repertório que está aberto no Multitracks, com o volume, o pan e o mudo como estão aqui.${sections}`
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
  changed: (p: ChangedParts): string => {
    const what = partsText(p)
    if (!p.known) return `Se quiser, o Multitracks passa a usar ${what} daqui, sem mexer no volume nem no resto.${keepsYours(p)}`
    const many = p.sections || (p.click && p.guide)
    return `${what.charAt(0).toUpperCase()}${what.slice(1)} ${many ? 'mudaram' : 'mudou'} aqui depois que ela foi levada. Atualizar troca só isso no Multitracks, sem mexer no volume nem no resto.${keepsYours(p)}`
  },
  update: 'ATUALIZAR NO MULTITRACKS',
  updating: 'Atualizando no Multitracks',
  updateFailedTitle: 'O Multitracks não foi atualizado',
  updateError: 'Não deu pra atualizar agora. Confira a internet e tente de novo.',
  updated: 'Pronto, o Multitracks vai usar a versão daqui',
  // Com a VS tocando, o palco só troca na parada: a frase não pode dizer que já trocou.
  updatedText: (p: ChangedParts) => `A música do repertório passa a usar ${partsText(p)} daqui. Se ela estiver tocando agora, a troca entra quando parar.${keepsYours(p)}`,
} as const
