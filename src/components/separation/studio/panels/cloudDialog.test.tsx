// @vitest-environment jsdom
// Salvar na nuvem, na tela da Separação: o formulário de hoje (CloudSaveForm) numa janela do palco.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { fakeSession, type FakeSessionPatch } from '../../../../test/fakeSeparationSession'
import { CloudDialog } from './CloudDialog'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { cleanup(); vi.useRealTimers() })

const cloud = (over: object) => ({ cover: null, publishGlobal: false, saving: false, progress: 0, status: '', message: null, ...over })
function mount(patch: FakeSessionPatch = {}, over: { showBpm?: boolean; isAdmin?: boolean } = {}) {
  const session = fakeSession(patch)
  const onClose = vi.fn()
  const view = (s = session) => <CloudDialog open session={s} showBpm isAdmin={false} onClose={onClose} {...over} />
  const r = render(view())
  return { session, onClose, again: (p: FakeSessionPatch) => r.rerender(view(fakeSession(p))) }
}
const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

describe('CloudDialog', () => {
  it('nome, artista e tom mudam a separação aberta; capa e visibilidade, só a publicação', () => {
    const { session } = mount({}, { isAdmin: true })
    expect(screen.getByText('Salvando projeto multi-faixa de 6 canais na sua biblioteca.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Música *'), { target: { value: 'Outra' } })
    expect(session.setMeta).toHaveBeenLastCalledWith({ songName: 'Outra' })
    fireEvent.change(screen.getByLabelText('Artista'), { target: { value: 'Coral' } })
    expect(session.setMeta).toHaveBeenLastCalledWith({ artist: 'Coral' })
    fireEvent.change(screen.getByLabelText('Tom'), { target: { value: 'G' } })
    expect(session.setMeta).toHaveBeenLastCalledWith({ songKey: 'G' })
    fireEvent.click(screen.getByRole('switch', { name: /Visibilidade global/ }))
    expect(session.files.setCloud).toHaveBeenLastCalledWith({ publishGlobal: true })
    const img = new File(['c'], 'capa.png', { type: 'image/png' })
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [img] } })
    expect(session.files.setCloud).toHaveBeenLastCalledWith({ cover: img })
  })

  it('o BPM digitado só vale quando a pessoa publica (ou sai do campo), e antes de publicar', async () => {
    const calls: string[] = []
    const { session } = mount({ click: { setBpm: vi.fn((t: string) => { calls.push(`bpm ${t}`) }) } })
    vi.mocked(session.publish).mockImplementation(async () => { calls.push('publicou'); return true })
    const field = screen.getByLabelText('BPM (IA)') as HTMLInputElement
    expect(field.value).toBe('68')
    fireEvent.change(field, { target: { value: '7' } })
    fireEvent.change(field, { target: { value: '72' } })
    expect(field.value).toBe('72')
    expect(calls).toEqual([])
    await act(async () => { fireEvent.click(btn('Salvar & publicar')) })
    expect(calls).toEqual(['bpm 72', 'publicou'])
    cleanup()
    const b = mount()
    fireEvent.change(screen.getByLabelText('BPM (IA)'), { target: { value: '80' } })
    fireEvent.blur(screen.getByLabelText('BPM (IA)'))
    expect(b.session.click.setBpm).toHaveBeenCalledWith('80')
  })

  it('sem a detecção no plano não há BPM no formulário, e só o admin vê a visibilidade', () => {
    mount({}, { showBpm: false })
    expect(screen.queryByLabelText('BPM (IA)')).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('publicando não fecha: nem no X, nem no Esc, nem tocando fora', () => {
    const { onClose } = mount({ files: { cloud: cloud({ saving: true, progress: 40, status: 'Enviando Voz pra nuvem (5 de 6)...' }) } })
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40')
    expect(btn('Fechar').disabled).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    const overlay = screen.getByRole('dialog').parentElement!
    fireEvent.pointerDown(overlay); fireEvent.click(overlay)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('publicado: mostra Pronto!, já dá pra fechar, e fecha sozinha em 2 segundos', () => {
    const { session, onClose } = mount({ files: { cloud: cloud({ saving: true, progress: 100, status: 'Sucesso! Música publicada na nuvem.' }) } })
    expect(screen.getByText('Pronto!')).toBeTruthy()
    expect(btn('Fechar').disabled).toBe(false)
    act(() => { vi.advanceTimersByTime(1900) })
    expect(onClose).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(200) })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(session.files.resetCloud).toHaveBeenCalled()
  })

  it('o erro aparece em alerta, com o formulário de volta', () => {
    mount({ files: { cloud: cloud({ message: 'Preencha o Nome da Música.' }) } })
    expect(screen.getByRole('alert').textContent).toBe('Preencha o Nome da Música.')
    expect(btn('Salvar & publicar').disabled).toBe(false)
  })
})
