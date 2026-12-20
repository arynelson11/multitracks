// Os encaixes da tela da Separação (plano de 2026-12-20): o que a tela recebe de quem monta ela
// (SeparatorStudio), a ligação com o Multitracks (feita pelo App) e as peças que ela abre. Só tipos.
import type { ReactNode } from 'react'
import type { SaveSeparation } from '../../../hooks/separation/useSeparationSave'
import type { SeparationSource } from '../../../hooks/separation/useSeparationTracks'
import type { SavedSeparation } from '../../../hooks/useSeparationLibrary'
import type { SeparationSession } from '../../../hooks/useSeparationSession'
import type { Marker } from '../../../types'

/** O que o plano da pessoa libera. O que não libera continua tocável e chama `onBlocked`. */
export interface StudioPlan { download: boolean; cloud: boolean; voiceGuide: boolean; bpmDetection: boolean }
export type BlockedFeature = keyof StudioPlan

/** Por que não foi pro Multitracks, com a frase pronta pra tela. */
export interface SendError { kind: 'internet' | 'sumiu' | 'sem-espaco' | 'grande-demais' | 'falhou'; text: string }
export type SendResult = { ok: true } | { ok: false; cancelled: true } | { ok: false; cancelled?: false; error: SendError }

export interface SendOptions {
  signal: AbortSignal
  /** Faixas já gravadas no aparelho. */
  onProgress(done: number, total: number): void
  /** As faixas estão no aparelho e o palco vai decodificar: com pouca memória, a tela solta o áudio dela aqui. */
  onLoading(): void
}

/** O que vai pro lugar do que está no palco: só o que vier. */
export interface StageUpdate {
  click?: File
  guide?: File
  /** `from`: as seções que já tinham ido daqui (`sectionsKey`). Se as do palco são outras, alguém mexeu nelas lá, e ficam. */
  sections?: { to: readonly Marker[]; from: readonly string[] }
}

/** A ligação com o Multitracks. */
export interface StageLink {
  /** A separação já está no repertório aberto. */
  has(sepId: string): boolean
  /** Leva pro repertório sem sair da tela e sem trocar a música atual do palco. Tudo ou nada. */
  send(sep: SavedSeparation, o: SendOptions): Promise<SendResult>
  /** Troca, na música do repertório, só o click, a voz guia e as seções (o que vier). Falso se não deu. */
  update(sepId: string, what: StageUpdate): Promise<boolean>
  /** Fecha a Separação e vai pra essa música no palco. */
  open(sepId: string): void
}

export interface SeparationStudioProps {
  source: SeparationSource
  userId: string | null
  isAdmin: boolean
  plan: StudioPlan
  saveSeparation: SaveSeparation
  /** Nulo: sem onde pôr (o botão de levar não aparece). */
  stage: StageLink | null
  /** Recurso fora do plano: quem monta decide entre a tela de limite do Livre e os Planos. */
  onBlocked(feature: BlockedFeature): void
  onBack(): void
  /** Tocando aqui: a tela de limite e os Planos do Livre esperam parar. */
  onPlayingChange(playing: boolean): void
  /** O anúncio do fim da separação (só no Livre), embaixo das faixas. */
  ad?: ReactNode
}

export type StudioTool = 'guia' | 'bpm' | 'baixar'

/** O painel da direita (no celular, sobe de baixo). */
export interface ToolPanelProps {
  tool: StudioTool
  session: SeparationSession
  plan: StudioPlan
  isAdmin: boolean
  onBlocked(feature: BlockedFeature): void
  onClose(): void
}

/** Levar, atualizar ou abrir no Multitracks. */
export interface SendDialogProps {
  open: boolean
  session: SeparationSession
  stage: StageLink
  onClose(): void
}
