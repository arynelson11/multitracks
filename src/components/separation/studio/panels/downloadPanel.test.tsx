// @vitest-environment jsdom
// O painel BAIXAR da tela da Separação e a moldura dos três painéis (título, fechar, corpo que rola e pé).
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { clickTrack, fakeSession, guideTrack, SIX } from '../../../../test/fakeSeparationSession'
import { ToolPanel } from '../ToolPanel'

afterEach(cleanup)

type Props = ComponentProps<typeof ToolPanel>
const ALL = { download: true, cloud: true, voiceGuide: true, bpmDetection: true }
const FREE = { download: false, cloud: false, voiceGuide: false, bpmDetection: false }
const props = (over: Partial<Props> = {}): Props => ({ tool: 'baixar', session: fakeSession(), plan: ALL, isAdmin: false, onBlocked: vi.fn(), onClose: vi.fn(), ...over })
const btn = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement

describe('a moldura do painel', () => {
  it('tem o título da ferramenta, fecha no X, e o pé fica fora do corpo que rola', () => {
    const p = props()
    const { container, rerender } = render(<ToolPanel {...p} />)
    const aside = container.querySelector('aside')!
    expect(aside.getAttribute('data-tool-panel')).toBe('baixar')
    expect(screen.getByRole('complementary', { name: 'Baixar as faixas' })).toBe(aside)
    const body = container.querySelector('[data-panel-body]')!
    expect(body.className).toContain('overflow-y-auto')
    expect(body.contains(btn('SALVAR NA NUVEM'))).toBe(false)
    expect(container.querySelector('[data-panel-foot]')!.contains(btn('SALVAR NA NUVEM'))).toBe(true)
    fireEvent.click(btn('Fechar')); expect(p.onClose).toHaveBeenCalledTimes(1)
    rerender(<ToolPanel {...p} tool="guia" />)
    expect(screen.getByRole('heading', { name: 'Voz guia' })).toBeTruthy()
    rerender(<ToolPanel {...p} tool="bpm" />)
    expect(screen.getByRole('heading', { name: 'BPM e click' })).toBeTruthy()
  })
})

describe('BAIXAR', () => {
  it('uma linha por faixa, com o nome da tela, e cada botão baixa a faixa dele no formato escolhido', () => {
    const stems = [clickTrack(), guideTrack(), ...SIX]
    const p = props({ session: fakeSession({ stems }) })
    render(<ToolPanel {...p} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => within(r).getByText(/^(Click|Voz guia|Bateria|Baixo|Guitarra|Piano|Voz|Outros)$/).textContent))
      .toEqual(['Click', 'Voz guia', 'Bateria', 'Baixo', 'Guitarra', 'Piano', 'Voz', 'Outros'])
    fireEvent.click(btn('Baixar Voz em WAV'))
    expect(p.session.files.download).toHaveBeenCalledWith(stems[6])
    fireEvent.click(screen.getByRole('radio', { name: 'MP3' }))
    expect(p.session.files.setFormat).toHaveBeenCalledWith('mp3')
    cleanup()
    render(<ToolPanel {...props({ session: fakeSession({ files: { format: 'mp3' } }) })} />)
    expect(btn('Baixar Baixo em MP3').disabled).toBe(false)
    expect(screen.getByRole('radio', { name: 'MP3' }).getAttribute('aria-checked')).toBe('true')
  })

  it('o desenho da faixa é da cor da família, a mesma da mesa, e não da cor antiga gravada na separação', () => {
    const stems = SIX.map((s) => ({ ...s, color: '#ef4444' }))
    const { container } = render(<ToolPanel {...props({ session: fakeSession({ stems }) })} />)
    const color = (id: string) => container.querySelector<HTMLElement>(`[data-download-row="${id}"] > span`)!.style.color
    expect(color('bass')).toBe('rgb(34, 197, 94)')
    expect(color('guitar')).toBe('rgb(20, 184, 166)')
    expect(color('other')).toBe('rgb(236, 72, 153)')
  })

  it('baixando: só a faixa da vez espera, as outras continuam tocáveis', () => {
    render(<ToolPanel {...props({ session: fakeSession({ files: { downloadingId: 'bass' } }) })} />)
    const busy = btn('Baixando Baixo')
    expect(busy.disabled).toBe(true)
    expect(busy.textContent).toBe('BAIXANDO')
    expect(btn('Baixar Bateria em WAV').disabled).toBe(false)
  })

  it('a faixa que não baixou mostra a frase em alerta', () => {
    render(<ToolPanel {...props({ session: fakeSession({ files: { downloadError: 'Erro ao baixar a faixa. Tenta de novo.' } }) })} />)
    expect(screen.getByRole('alert').textContent).toBe('Erro ao baixar a faixa. Tenta de novo.')
  })

  it('fora do plano: tudo continua tocável, diz o motivo e quem monta decide', () => {
    const p = props({ plan: FREE })
    render(<ToolPanel {...p} />)
    const bass = btn('Baixar Baixo em WAV')
    expect(bass.disabled).toBe(false)
    expect(bass.title).toBe('Download disponível nos planos pagos')
    fireEvent.click(bass)
    expect(p.onBlocked).toHaveBeenLastCalledWith('download')
    expect(p.session.files.download).not.toHaveBeenCalled()
    const cloud = btn('SALVAR NA NUVEM')
    expect(cloud.title).toBe('Salvar na nuvem disponível nos planos pagos')
    fireEvent.click(cloud)
    expect(p.onBlocked).toHaveBeenLastCalledWith('cloud')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('SALVAR NA NUVEM abre a janela, e fechar volta pro painel', () => {
    const p = props()
    render(<ToolPanel {...p} />)
    const cloud = btn('SALVAR NA NUVEM')
    cloud.focus()
    fireEvent.click(cloud)
    const dialog = screen.getByRole('dialog', { name: 'Salvar na nuvem' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(p.session.files.resetCloud).toHaveBeenCalled()
    expect(document.activeElement).toBe(cloud)
  })
})
