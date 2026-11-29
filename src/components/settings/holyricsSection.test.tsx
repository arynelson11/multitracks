// @vitest-environment jsdom
// Configurações > Holyrics (Task 3): o que fica gravado (só neste computador, na chave ps-holyrics),
// o teste de conexão com os textos do desenho e a seção no site e no app de computador.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type { HolyricsAction, HolyricsResult } from '../../lib/holyrics/request'
import {
  HOLYRICS_SETTINGS_KEY, HOLYRICS_TEXTS, readHolyricsSettings, setHolyricsStatus, testHolyricsConnection, writeHolyricsSettings,
} from '../../lib/holyrics/settings'
import { HolyricsSection } from './HolyricsSection'

const TRAVESSAO = String.fromCharCode(0x2014)
const PROIBIDAS = /\b(next|play|cancel|start|repeat|section|edit|settings|upgrade)\b/i
const PADRAO = { enabled: false, address: '127.0.0.1:8091', token: '' }

const CONECTADO = 'Conectado ao Holyrics.'
const SEM_RESPOSTA = 'O Holyrics não respondeu nesse endereço. Confira se ele está aberto e com o API Server ligado.'
const CODIGO = 'O código de acesso não foi aceito.'
const SITE = 'A integração com o Holyrics funciona no app de computador.'

beforeEach(() => {
  localStorage.clear()
  writeHolyricsSettings(PADRAO)
  localStorage.clear()
  setHolyricsStatus(null)
})
afterEach(cleanup)

describe('o que fica gravado', () => {
  it('sem nada gravado, o padrão: desligado, 127.0.0.1:8091 e sem código', async () => {
    vi.resetModules()
    const fresh = await import('../../lib/holyrics/settings')
    expect(fresh.readHolyricsSettings()).toEqual(PADRAO)
  })

  it('grava na chave própria ps-holyrics e lê de volta, também numa sessão nova', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    writeHolyricsSettings({ enabled: true, address: '192.168.0.10:8091', token: 'abc' })
    expect(readHolyricsSettings()).toEqual({ enabled: true, address: '192.168.0.10:8091', token: 'abc' })
    expect(HOLYRICS_SETTINGS_KEY).toBe('ps-holyrics')
    expect(setItem.mock.calls.map((c) => c[0])).toEqual(['ps-holyrics'])
    vi.resetModules()
    const fresh = await import('../../lib/holyrics/settings')
    expect(fresh.readHolyricsSettings()).toEqual({ enabled: true, address: '192.168.0.10:8091', token: 'abc' })
  })

  it('o código nunca vai pras configurações do app (mt_app_settings)', () => {
    writeHolyricsSettings({ enabled: true, address: '127.0.0.1:8091', token: 'segredo-123' })
    expect(localStorage.getItem('mt_app_settings') ?? '').not.toContain('segredo-123')
  })

  it('valor estragado vira o padrão de cada campo', async () => {
    localStorage.setItem('ps-holyrics', JSON.stringify({ enabled: 'sim', address: 42, token: 'abc' }))
    vi.resetModules()
    const fresh = await import('../../lib/holyrics/settings')
    expect(fresh.readHolyricsSettings()).toEqual({ ...PADRAO, token: 'abc' })
    localStorage.setItem('ps-holyrics', '{nao e json')
    vi.resetModules()
    const again = await import('../../lib/holyrics/settings')
    expect(again.readHolyricsSettings()).toEqual(PADRAO)
  })

  it('localStorage que lança não quebra: lê o padrão e o que se grava fica na memória', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado') })
    vi.resetModules()
    const fresh = await import('../../lib/holyrics/settings')
    expect(fresh.readHolyricsSettings()).toEqual(PADRAO)
    expect(() => fresh.writeHolyricsSettings({ enabled: true, address: '127.0.0.1:8091', token: 'x' })).not.toThrow()
    expect(fresh.readHolyricsSettings()).toEqual({ enabled: true, address: '127.0.0.1:8091', token: 'x' })
  })
})

type Call = (a: HolyricsAction, body?: unknown) => Promise<HolyricsResult>
const OK: HolyricsResult = { ok: true, data: { version: '2.30.0', permissions: 'GetCurrentPresentation' } }
function roteiro(r: Partial<Record<HolyricsAction, HolyricsResult>>) {
  const calls: { a: HolyricsAction; body?: unknown }[] = []
  const call: Call = async (a, body) => {
    calls.push({ a, body })
    return r[a] ?? { ok: false, error: 'resposta', detail: 'sem roteiro' }
  }
  return { call, calls }
}

describe('testHolyricsConnection', () => {
  it('código válido com todas as permissões: conectado, pedindo as ações da integração', async () => {
    const { call, calls } = roteiro({ GetTokenInfo: OK, CheckPermissions: { ok: true, data: undefined } })
    expect(await testHolyricsConnection(call)).toEqual({ ok: true, text: CONECTADO })
    expect(calls).toEqual([
      { a: 'GetTokenInfo', body: undefined },
      { a: 'CheckPermissions', body: { actions: 'SearchLyrics,ShowLyrics,GetCurrentPresentation,ActionGoToIndex,ActionGoToSlideDescription,GetSlideDescriptions' } },
    ])
  })

  it('sem resposta (ou endereço recusado): a frase do API Server', async () => {
    expect(await testHolyricsConnection(roteiro({ GetTokenInfo: { ok: false, error: 'sem-resposta' } }).call)).toEqual({ ok: false, text: SEM_RESPOSTA })
    expect(await testHolyricsConnection(roteiro({ GetTokenInfo: { ok: false, error: 'endereco' } }).call)).toEqual({ ok: false, text: SEM_RESPOSTA })
  })

  it('código recusado', async () => {
    expect(await testHolyricsConnection(roteiro({ GetTokenInfo: { ok: false, error: 'codigo' } }).call)).toEqual({ ok: false, text: CODIGO })
  })

  it('falta permissão: a lista das ações e, com o pedido aberto no Holyrics, o aviso pra aprovar lá', async () => {
    const falta: HolyricsResult = { ok: false, error: 'resposta', unauthorized: ['SearchLyrics', 'ShowLyrics'], requestStatus: 'pending' }
    expect(await testHolyricsConnection(roteiro({ GetTokenInfo: OK, CheckPermissions: falta }).call)).toEqual({
      ok: false, text: 'Falta permissão no código de acesso: SearchLyrics, ShowLyrics. O Holyrics abriu um pedido pra liberar: aprove lá.',
    })
    const semPedido: HolyricsResult = { ok: false, error: 'resposta', unauthorized: ['ShowLyrics'], requestStatus: 'denied' }
    expect(await testHolyricsConnection(roteiro({ GetTokenInfo: OK, CheckPermissions: semPedido }).call)).toEqual({
      ok: false, text: 'Falta permissão no código de acesso: ShowLyrics.',
    })
  })

  it('Holyrics mais antigo, sem o GetTokenInfo: confere com uma leitura que existe desde o 2.19', async () => {
    const antigo: HolyricsResult = { ok: false, error: 'resposta', detail: 'unauthorized action', unauthorized: ['GetTokenInfo'] }
    const ok = roteiro({ GetTokenInfo: antigo, GetCurrentPresentation: { ok: true, data: null } })
    expect(await testHolyricsConnection(ok.call)).toEqual({ ok: true, text: CONECTADO })
    expect(ok.calls.map((c) => c.a)).toEqual(['GetTokenInfo', 'GetCurrentPresentation'])
    const semLeitura = roteiro({ GetTokenInfo: antigo, GetCurrentPresentation: { ok: false, error: 'resposta', unauthorized: ['GetCurrentPresentation'] } })
    expect(await testHolyricsConnection(semLeitura.call)).toEqual({ ok: false, text: 'Falta permissão no código de acesso: GetCurrentPresentation.' })
  })

  it('pedido que lança não quebra: vira a frase do API Server', async () => {
    const call: Call = async () => { throw new Error('ipc caiu') }
    expect(await testHolyricsConnection(call)).toEqual({ ok: false, text: SEM_RESPOSTA })
  })
})

type Bridge = NonNullable<ComponentProps<typeof HolyricsSection>['bridgeCall']>

describe('HolyricsSection', () => {
  it('no site, só a frase do app de computador', () => {
    const { container } = render(<HolyricsSection desktop={false} />)
    expect(container.textContent).toContain(SITE)
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Testar conexão' })).toBeNull()
  })

  it('no app: a chave, o endereço, o código escondido e o botão', () => {
    render(<HolyricsSection desktop bridgeCall={vi.fn<Bridge>()} />)
    expect(screen.getByRole('switch', { name: 'Ligar ao Holyrics' }).getAttribute('aria-checked')).toBe('false')
    expect((screen.getByLabelText('Endereço do Holyrics') as HTMLInputElement).value).toBe('127.0.0.1:8091')
    const code = screen.getByLabelText('Código de acesso') as HTMLInputElement
    expect(code.type).toBe('password')
    expect(code.value).toBe('')
    expect(screen.getByRole('button', { name: 'Testar conexão' })).toBeTruthy()
    expect(screen.queryByText(SITE)).toBeNull()
  })

  it('ligar, o endereço e o código gravam na hora', () => {
    render(<HolyricsSection desktop bridgeCall={vi.fn<Bridge>()} />)
    fireEvent.click(screen.getByRole('switch', { name: 'Ligar ao Holyrics' }))
    fireEvent.change(screen.getByLabelText('Endereço do Holyrics'), { target: { value: '192.168.0.10:8091' } })
    fireEvent.change(screen.getByLabelText('Código de acesso'), { target: { value: 'abc' } })
    expect(readHolyricsSettings()).toEqual({ enabled: true, address: '192.168.0.10:8091', token: 'abc' })
    expect(screen.getByRole('switch', { name: 'Ligar ao Holyrics' }).getAttribute('aria-checked')).toBe('true')
  })

  it('Testar conexão pede pelo canal do app com o endereço e o código sem espaço e mostra a resposta embaixo', async () => {
    writeHolyricsSettings({ enabled: false, address: ' 127.0.0.1:8091 ', token: ' abc\n' })
    const bridgeCall = vi.fn<Bridge>(async (i) => (i.action === 'GetTokenInfo' ? OK : { ok: true, data: undefined }))
    render(<HolyricsSection desktop bridgeCall={bridgeCall} />)
    fireEvent.click(screen.getByRole('button', { name: 'Testar conexão' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(CONECTADO))
    expect(bridgeCall.mock.calls[0][0]).toEqual({ address: '127.0.0.1:8091', token: 'abc', action: 'GetTokenInfo', body: undefined })
  })

  it('o estado que o palco deixa (o último erro) aparece na seção', () => {
    render(<HolyricsSection desktop bridgeCall={vi.fn<Bridge>()} />)
    expect(screen.queryByRole('status')?.textContent ?? '').toBe('')
    act(() => setHolyricsStatus({ ok: false, text: SEM_RESPOSTA }))
    expect(screen.getByRole('status').textContent).toBe(SEM_RESPOSTA)
  })

  it('mexer no endereço ou no código apaga a resposta antiga', () => {
    render(<HolyricsSection desktop bridgeCall={vi.fn<Bridge>()} />)
    act(() => setHolyricsStatus({ ok: false, text: CODIGO }))
    fireEvent.change(screen.getByLabelText('Código de acesso'), { target: { value: 'novo' } })
    expect(screen.queryByRole('status')?.textContent ?? '').toBe('')
  })

  it('a frase da letra não achada aparece na seção (revisão, achado 7)', () => {
    render(<HolyricsSection desktop bridgeCall={vi.fn<Bridge>()} />)
    act(() => setHolyricsStatus({ ok: false, text: HOLYRICS_TEXTS.notFound('Música Teste') }))
    expect(screen.getByRole('status').textContent).toBe('Conectado, mas não achei no Holyrics uma letra com o nome \u201cMúsica Teste\u201d.')
    expect(HOLYRICS_TEXTS.notFound('Música Teste')).not.toContain(TRAVESSAO)
  })

  it('nenhum texto com travessão nem palavra em inglês do palco', async () => {
    const roots = [render(<HolyricsSection desktop={false} />).container]
    const bridgeCall = vi.fn<Bridge>(async () => ({ ok: false, error: 'resposta', unauthorized: ['ShowLyrics'], requestStatus: 'pending' }))
    roots.push(render(<HolyricsSection desktop bridgeCall={bridgeCall} />).container)
    act(() => setHolyricsStatus({ ok: false, text: SEM_RESPOSTA }))
    for (const root of roots) {
      const t = root.textContent!
      expect(t.length).toBeGreaterThan(0)
      expect(t).not.toContain(TRAVESSAO)
      expect(t).not.toMatch(PROIBIDAS)
      for (const el of root.querySelectorAll('[aria-label],[title],[placeholder]')) {
        for (const attr of ['aria-label', 'title', 'placeholder']) expect(el.getAttribute(attr) ?? '').not.toContain(TRAVESSAO)
      }
    }
    for (const text of [CONECTADO, SEM_RESPOSTA, CODIGO, SITE]) expect(text).not.toContain(TRAVESSAO)
  })
})
