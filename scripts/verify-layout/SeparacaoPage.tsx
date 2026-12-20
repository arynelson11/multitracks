// A tela da Separação no verificador: a `SeparationStudio` de verdade, com a sessão de mentira do estado
// (separacao.ts), o Multitracks parado e, no Livre, o anúncio do fim da separação de verdade.
import { AdSlot } from '../../src/components/livre/AdSlot'
import { SeparationStudio } from '../../src/components/separation/studio/SeparationStudio'
import type { SeparationStudioProps, StageLink } from '../../src/components/separation/studio/contracts'
import { ARTIST, SEP_ID, SONG_NAME, type SeparacaoEstado } from './separacao'

const noop = () => {}
const PAID = { download: true, cloud: true, voiceGuide: true, bpmDetection: true }
const FREE = { ...PAID, download: false, cloud: false }
const SOURCE: SeparationStudioProps['source'] = { id: SEP_ID, songName: SONG_NAME, artist: ARTIST, bpm: '72.5', songKey: 'F#', createdAt: 1, stems: [], voiceCues: [] }
/** Já no repertório: a do click e da voz guia que mudaram, e a tocando (o botão NO REPERTÓRIO na barra). */
const SENT: readonly SeparacaoEstado[] = ['separacao-oito', 'separacao-atualizar']

export function SeparacaoPage({ estado }: { estado: SeparacaoEstado }) {
  const livre = estado === 'separacao-livre'
  const stage: StageLink = { has: () => SENT.includes(estado), send: () => new Promise(noop), update: async () => true, open: noop }
  return (
    <SeparationStudio
      source={SOURCE} userId="verificador" isAdmin={!livre} plan={livre ? FREE : PAID} saveSeparation={async () => SEP_ID} stage={stage}
      onBlocked={noop} onBack={noop} onPlayingChange={noop}
      ad={livre ? <AdSlot placement="separation-done" userId="verificador" isLivre quiet justSeparated onCta={noop} /> : undefined}
    />
  )
}
