// @vitest-environment jsdom
// v1.4.32: o lápis de cada música do REPERTÓRIOS abre o diálogo de renomear daquela música (aberta
// ou não). As peças de verdade (o painel e o diálogo) montadas como o App monta: o estado do
// diálogo guarda a id da música, o lápis de outra música não troca o diálogo aberto, o diálogo
// remonta por música (key) e o Salvar renomeia pela id (o renameSong do motor). O App inteiro
// não monta no teste; a ligação no texto do App fica no appWiring.test.ts.
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RepertoirePanel } from './RepertoirePanel'
import { TextPromptDialog } from '../TextPromptDialog'
import { songNameError } from '../../lib/textPromptRules'

afterEach(cleanup)

interface Song { id: string; name: string }
const INICIO: Song[] = [
  { id: 's1', name: 'Fé' },
  { id: 's2', name: 'Eu era Órfão' },
  { id: 's3', name: 'Ousado Amor' },
]

/** O pedaço do App: o painel, o estado do diálogo pela id e o renameSong. */
function Palco({ onPanelClose }: { onPanelClose: () => void }) {
  const [playlist, setPlaylist] = useState(INICIO)
  const [textPrompt, setTextPrompt] = useState<{ songId: string; name: string; title: string } | null>(null)
  const promptRenameSong = (songId: string) => {
    const song = playlist.find((s) => s.id === songId)
    if (!song) return
    setTextPrompt((open) => open ?? { songId: song.id, name: song.name, title: song.name })
  }
  const renameSong = (id: string, name: string) => setPlaylist((list) => list.map((s) => (s.id === id ? { ...s, name } : s)))
  return (
    <>
      <RepertoirePanel
        open songs={playlist} activeIndex={0} isPlaying={false} notes=""
        onNotesChange={vi.fn()} onSelect={vi.fn()} onReorder={vi.fn()} onRemove={vi.fn()} onRename={promptRenameSong}
        onNew={vi.fn()} onExport={vi.fn()} onImport={vi.fn()} onClose={onPanelClose}
      />
      {textPrompt && (
        <TextPromptDialog
          key={textPrompt.songId}
          title={`Renomear ${textPrompt.title}`} label="Nome da música" initialValue={textPrompt.name}
          validate={songNameError} onCancel={() => setTextPrompt(null)}
          onSubmit={(v) => { const { songId } = textPrompt; setTextPrompt(null); renameSong(songId, v) }}
        />
      )}
    </>
  )
}

const campo = () => screen.getByLabelText('Nome da música') as HTMLInputElement

describe('renomear pelo lápis do REPERTÓRIOS', () => {
  it('renomeia a música que não está aberta, só ela, e o painel continua aberto', () => {
    const onPanelClose = vi.fn()
    render(<Palco onPanelClose={onPanelClose} />)
    // O clique foca o botão no Chrome e no app de computador (o jsdom não foca sozinho).
    const lapis = screen.getByRole('button', { name: 'Renomear Ousado Amor' })
    lapis.focus()
    fireEvent.click(lapis)
    expect(screen.getByRole('dialog', { name: 'Renomear Ousado Amor' })).toBeTruthy()
    expect(campo().value).toBe('Ousado Amor')
    fireEvent.change(campo(), { target: { value: '  Ousado Amor (ao vivo) ' } })
    fireEvent.submit(campo().form!)
    expect(screen.queryByRole('dialog', { name: /^Renomear/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Renomear Ousado Amor (ao vivo)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Renomear Fé' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Renomear Eu era Órfão' })).toBeTruthy()
    expect(screen.getByRole('dialog', { name: 'Repertório' })).toBeTruthy()
    expect(onPanelClose).not.toHaveBeenCalled()
    // O foco volta pro lápis de onde o diálogo abriu (o mesmo botão, já com o nome novo).
    expect(document.activeElement).toBe(lapis)
    expect(lapis.getAttribute('aria-label')).toBe('Renomear Ousado Amor (ao vivo)')
  })

  it('Esc no diálogo cancela só ele: o REPERTÓRIOS por baixo continua aberto e o nome não muda', () => {
    const onPanelClose = vi.fn()
    render(<Palco onPanelClose={onPanelClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Eu era Órfão' }))
    fireEvent.change(campo(), { target: { value: 'Outro nome' } })
    fireEvent.keyDown(campo(), { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: /^Renomear/ })).toBeNull()
    expect(onPanelClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Renomear Eu era Órfão' })).toBeTruthy()
    // Sem o diálogo, o Esc volta a fechar o painel.
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onPanelClose).toHaveBeenCalledTimes(1)
  })

  it('nome vazio não salva', () => {
    render(<Palco onPanelClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Fé' }))
    fireEvent.change(campo(), { target: { value: '   ' } })
    fireEvent.submit(campo().form!)
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Renomear Fé' })).toBeTruthy()
  })

  // Revisão da v1.4.32 (Minor 1): com o diálogo aberto pra A, o lápis de B (pelo teclado, antes
  // do Tab preso) trocava a música do diálogo e mantinha o texto de A: o Salvar dava a B o nome de A.
  it('o lápis de outra música com o diálogo aberto não troca a música: o Salvar renomeia só a de antes', () => {
    render(<Palco onPanelClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Fé' }))
    expect(screen.getByRole('dialog', { name: 'Renomear Fé' })).toBeTruthy()
    fireEvent.change(campo(), { target: { value: 'Fé (versão nova)' } })
    // O lápis de B, ainda na página por baixo do diálogo.
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Eu era Órfão' }))
    expect(screen.getByRole('dialog', { name: 'Renomear Fé' })).toBeTruthy()
    expect(campo().value).toBe('Fé (versão nova)')
    fireEvent.submit(campo().form!)
    expect(screen.getByRole('button', { name: 'Renomear Fé (versão nova)' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Renomear Eu era Órfão' })).toBeTruthy()
    // Fechado, o lápis de B abre o diálogo de B com o nome de B (o diálogo remonta por música).
    fireEvent.click(screen.getByRole('button', { name: 'Renomear Eu era Órfão' }))
    expect(screen.getByRole('dialog', { name: 'Renomear Eu era Órfão' })).toBeTruthy()
    expect(campo().value).toBe('Eu era Órfão')
  })
})
