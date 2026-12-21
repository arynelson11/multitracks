// Textos e contas de exibição das vistas do Separador (Parte 3). As palavras são as de hoje; o que
// aparecia em caixa alta só pelo CSS vira caixa de frase.
import type { SavedSeparation } from '../../hooks/useSeparationLibrary'
import type { StemCount } from '../../lib/plans'
import { friendlyReason } from '../separation/toolsCopy'

export const HOME_COPY = {
  back: 'Voltar',
  area: 'Separação',
  title: 'Minhas separações',
  upload: 'SEPARAR UMA MÚSICA',
  formats: 'MP3, WAV ou AAC.',
  dropHint: ' Dá pra soltar o arquivo em qualquer lugar desta tela.',
  drop: 'Solte a música pra separar',
  untitled: 'Sem título',
  emptyTitle: 'Nenhuma separação salva ainda.',
  emptyBody: 'Faça sua primeira separação e ela aparecerá aqui automaticamente.',
  loading: 'Carregando as separações',
  notAudio: 'Esse arquivo não é de áudio.',
  deleteError: 'Não deu pra excluir agora. Confira a internet e tente de novo.',
} as const

/** "1 salva", "N salvas" (hoje era "N salva(s)"). */
export function savedCount(n: number): string {
  return n === 1 ? '1 salva' : `${n} salvas`
}

export const STEM_OPTION_COPY: Record<StemCount, string> = {
  2: 'Voz, Instrumental',
  4: 'Voz, Bateria, Baixo, Outros',
  6: 'Voz, Bateria, Baixo, Guitarra, Piano, Outros',
}

export const OPTIONS_COPY = {
  back: 'Voltar',
  title: 'Separar faixas',
  subtitle: 'Selecione o nível de isolamento de instrumentos desejado',
  basic: 'Separação Básica',
  advanced: 'Separação Avançada',
} as const

export const PROGRESS_COPY = {
  title: 'Analisando Frequências',
  subtitle: 'Separação de faixas com IA',
  // Etapas da separação, faladas pra quem usa (sem nome de serviço nem termo técnico).
  steps: {
    start: 'Preparando a separação de faixas...',
    upload: 'Enviando a música...',
    separating: 'Separando as faixas...',
    waiting: 'Separando as faixas: as multitracks ficam prontas em alguns minutos.',
    lost: 'Sem resposta agora. A separação continua, e esta tela volta a acompanhar sozinha.',
  },
  done: (percent: number) => `${percent}% concluído`,
  // Erro no processamento (era alert): o motivo só quando é uma frase pra quem usa (sep-2 M2).
  processError: (why: string) => {
    const reason = friendlyReason(why)
    return reason ? `Erro no processamento: ${reason}` : 'Não deu pra separar agora. Confira a internet e tente de novo.'
  },
  startError: 'Não deu pra começar a separação. Tente de novo.',
  engineError: 'A separação não deu certo. Tente de novo.',
  lostError: 'Sem resposta há cinco minutos. Confira a internet e tente de novo.',
  slowError: 'A separação está demorando demais. Tente de novo mais tarde.',
  noOutput: 'A separação não devolveu as faixas. Tente de novo.',
} as const

/** "72 BPM, G": o BPM fora do 120 e o tom fora do "C", que são o padrão sem valor da separação. */
export function separationMusic(sep: Pick<SavedSeparation, 'songKey' | 'bpm'>): string {
  return [sep.bpm && sep.bpm !== '120' ? `${sep.bpm} BPM` : '', sep.songKey && sep.songKey !== 'C' ? sep.songKey : ''].filter(Boolean).join(', ')
}

export const trackCount = (n: number): string => (n === 1 ? '1 faixa' : `${n} faixas`)

/** A data do cartão, como hoje ("05 de nov."). */
export function separationDate(createdAt: number): string {
  return new Date(createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}
