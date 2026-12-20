// Ajudante dos testes do Separador: uma separação salva de mentira. Não entra no app.
import type { SavedSeparation } from '../../hooks/useSeparationLibrary'

/** Uma separação salva com as faixas pedidas e o mixer padrão (os nomes antigos, de antes da tela nova). */
export function savedSeparation(over: Partial<SavedSeparation> = {}): SavedSeparation {
  return {
    id: 'sep_1', songName: 'Grande é o Senhor', artist: 'Ministério', bpm: '72', songKey: 'G',
    stems: [
      { id: 'vocals', name: 'Vocais', url: 'https://r2/vocals.wav', color: '#06b6d4' },
      { id: 'drums', name: 'Bateria', url: 'https://r2/drums.wav', color: '#f59e0b' },
      { id: 'bass', name: 'Baixo', url: 'https://r2/bass.wav', color: '#8b5cf6' },
    ],
    voiceCues: [{ id: 'c1', time: 20, label: 'Verso 1', file: 'Song Sections/Portugese - Verse 1.wav' }],
    createdAt: Date.UTC(2026, 10, 18, 15),
    ...over,
  }
}
