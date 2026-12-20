import type { SeparationStudioProps } from './contracts'

/** Lugar da tela da Separação, trocado pela peça de verdade no passo 5 do plano. */
export function SeparationStudio(p: SeparationStudioProps) {
  return <div data-separation-studio="">{p.source.songName}</div>
}
