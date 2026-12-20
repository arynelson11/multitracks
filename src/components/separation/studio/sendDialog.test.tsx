// @vitest-environment jsdom
// A janela de levar a separação pro Multitracks, em todos os estados: perguntar, guardar antes, andamento
// faixa por faixa, erro, pronto, já está no repertório e atualizar.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readSepPrefs, writeSepPrefs } from '../../../lib/separation/sepPrefs'
import { sectionsKey, separationMarkers } from '../../../lib/separation/stageHandoff'
import { clickTrack, fakeSession, guideTrack, SIX, type FakeSessionPatch } from '../../../test/fakeSeparationSession'
import type { SendOptions, SendResult, StageLink } from './contracts'
import { SendDialog } from './SendDialog'

const memory = vi.hoisted(() => ({ now: null as 'celular' | null }))
vi.mock('../../../lib/memoryProfile', () => ({ memoryClassNow: () => memory.now }))

beforeEach(() => { memory.now = null; localStorage.clear() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

/** Um Multitracks de mentira: o teste diz quando cada faixa chega e como termina. */
function fakeStage(inRepertoire = false) {
  const sent: { o: SendOptions; sep: Parameters<StageLink['send']>[0]; end(r: SendResult): void; fail(e: unknown): void }[] = []
  const stage = {
    has: vi.fn(() => inRepertoire),
    send: vi.fn((sep: Parameters<StageLink['send']>[0], o: SendOptions) => new Promise<SendResult>((end, fail) => { sent.push({ sep, o, end, fail }) })),
    update: vi.fn<StageLink['update']>(async () => true),
    open: vi.fn(),
  }
  return { stage, sent }
}
function mount(patch: FakeSessionPatch = {}, inRepertoire = false) {
  const { stage, sent } = fakeStage(inRepertoire)
  const onClose = vi.fn()
  const session = fakeSession(patch)
  const r = render(<SendDialog open session={session} stage={stage} onClose={onClose} />)
  return { session, stage, sent, onClose, again: (p: FakeSessionPatch, open = true) => r.rerender(<SendDialog open={open} session={fakeSession(p)} stage={stage} onClose={onClose} />) }
}
const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const click = async (name: string) => { await act(async () => { fireEvent.click(btn(name)) }) }
const bars = () => [...document.querySelectorAll<HTMLElement>('[data-send-track]')]
const lit = () => bars().filter((b) => b.hasAttribute('data-lit')).length
const EIGHT = [clickTrack(), guideTrack(), ...SIX]
const FIM = 'no repertório que está aberto no Multitracks, com o volume, o pan e o mudo como estão aqui.'
const cue = (id: string, time: number, label: string) => ({ id, time, label, file: `Song Sections/Portugese - ${label}.wav` })
const CUES = [cue('a', 0, 'Intro'), cue('n', 8, '1'), cue('b', 12, 'Verso 1')]
const KEY = sectionsKey(separationMarkers(CUES))

describe('perguntar', () => {
  it('diz o que vai, com uma tira por faixa na cor dela, e abre com o foco no LEVAR', () => {
    const { onClose } = mount({ stems: EIGHT })
    expect(screen.getByRole('dialog', { name: 'Levar “Porta Aberta” pro Multitracks?' })).toBeTruthy()
    expect(screen.getByText(`As 6 faixas, o click e a voz guia entram ${FIM}`)).toBeTruthy()
    expect(screen.getByText('A separação continua guardada nesta área.')).toBeTruthy()
    expect(bars()).toHaveLength(8)
    expect(bars()[0].style.backgroundColor).toBe('rgb(148, 163, 184)')
    expect(lit()).toBe(0)
    expect(document.activeElement).toBe(btn('LEVAR'))
    fireEvent.click(btn('AGORA NÃO'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a tira é da cor da família, a mesma da mesa, e não da cor antiga gravada na separação', () => {
    mount({ stems: SIX.map((s) => ({ ...s, color: '#ef4444' })) })
    const color = (id: string) => document.querySelector<HTMLElement>(`[data-send-track="${id}"]`)!.style.backgroundColor
    expect(color('bass')).toBe('rgb(34, 197, 94)')
    expect(color('guitar')).toBe('rgb(20, 184, 166)')
    expect(color('other')).toBe('rgb(236, 72, 153)')
  })

  it('só com as faixas, e com 2 faixas e o click', () => {
    mount()
    expect(screen.getByText(`As 6 faixas entram ${FIM}`)).toBeTruthy()
    cleanup()
    mount({ stems: [clickTrack(), SIX[4], SIX[5]] })
    expect(screen.getByText(`As 2 faixas e o click entram ${FIM}`)).toBeTruthy()
  })

  it('com seções marcadas, diz que elas vão junto (a contagem não conta), mesmo sem a faixa de voz guia', () => {
    mount({ guide: { cues: CUES } })
    expect(screen.getByText(`As 6 faixas entram ${FIM} As 2 seções marcadas vão junto.`)).toBeTruthy()
  })

  it('fechada não desenha nada, e abrir de novo recomeça da pergunta', async () => {
    const m = mount()
    await click('LEVAR')
    await act(async () => { m.sent[0].end({ ok: true }) })
    expect(screen.getByText('Pronto, está no repertório')).toBeTruthy()
    m.again({}, false)
    expect(screen.queryByRole('dialog')).toBeNull()
    m.again({}, true)
    expect(btn('LEVAR')).toBeTruthy()
  })

  it('o click (ou a voz guia) ainda sendo feito: espera ele ficar pronto pra não levar o antigo', () => {
    const m = mount({ stems: EIGHT, click: { busy: 'click' } })
    expect(btn('LEVAR').disabled).toBe(true)
    expect(screen.getByText('O click ainda está sendo feito. Já já dá pra levar.')).toBeTruthy()
    m.again({ stems: EIGHT })
    expect(btn('LEVAR').disabled).toBe(false)
    m.again({ stems: EIGHT, guide: { busy: 'render' } })
    expect(screen.getByText('A voz guia ainda está sendo feita. Já já dá pra levar.')).toBeTruthy()
  })
})

describe('voz guia com marcação pendente', () => {
  it('avisa, oferece atualizar antes, e ainda dá pra levar como está', async () => {
    const m = mount({ stems: EIGHT, guide: { pending: true } })
    expect(screen.getByText('Você mudou as marcações, e a faixa de voz guia ainda está como antes.')).toBeTruthy()
    expect(btn('LEVAR').disabled).toBe(false)
    await click('ATUALIZAR A VOZ GUIA')
    expect(m.session.guide.commit).toHaveBeenCalledTimes(1)
    m.again({ stems: EIGHT, guide: { pending: true, busy: 'render' } })
    expect(btn('ATUALIZANDO A VOZ GUIA').disabled).toBe(true)
    expect(btn('LEVAR').disabled).toBe(true)
    m.again({ stems: EIGHT })
    expect(screen.queryByText(/Você mudou as marcações/)).toBeNull()
    // O botão que estava em foco sumiu: o foco não se perde fora da janela.
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
  })

  it('marcação sem a faixa de voz guia não é pendência: nada a atualizar', () => {
    mount({ guide: { pending: true } })
    expect(screen.queryByRole('button', { name: 'ATUALIZAR A VOZ GUIA' })).toBeNull()
  })

  it('se a voz guia não atualizou, a frase aparece aqui; a de uma detecção antiga, não', async () => {
    const failed = { stems: EIGHT, guide: { pending: true, message: 'Erro ao gerar canal de voz guia.' } }
    mount(failed)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByText(/Você mudou as marcações/)).toBeTruthy()
    await click('ATUALIZAR A VOZ GUIA')
    expect(screen.getByRole('alert').textContent).toBe('Erro ao gerar canal de voz guia.')
    expect(btn('ATUALIZAR A VOZ GUIA').disabled).toBe(false)
  })
})

describe('levar', () => {
  it('o andamento é o de verdade, faixa por faixa, e nada fecha a janela no meio', async () => {
    const { session, sent, onClose } = mount({ stems: EIGHT })
    await click('LEVAR')
    expect(sent[0].sep).toEqual(session.current())
    expect(session.save.now).not.toHaveBeenCalled()
    const bar = screen.getByRole('progressbar', { name: 'Levando as faixas' })
    expect(bar.getAttribute('aria-valuemax')).toBe('8')
    expect(screen.getByRole('status').textContent).toBe('Levando as faixas: 0 de 8')
    act(() => sent[0].o.onProgress(3, 8))
    expect(lit()).toBe(3)
    expect(bar.getAttribute('aria-valuenow')).toBe('3')
    expect(screen.getByRole('status').textContent).toBe('Levando as faixas: 3 de 8')
    expect(btn('Fechar').disabled).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    const overlay = screen.getByRole('dialog').parentElement!
    fireEvent.pointerDown(overlay); fireEvent.click(overlay)
    expect(onClose).not.toHaveBeenCalled()
    act(() => { sent[0].o.onProgress(8, 8); sent[0].o.onLoading() })
    expect(lit()).toBe(8)
    expect(screen.getByRole('status').textContent).toBe('Colocando no repertório')
  })

  it('cancelar avisa quem está baixando, espera parar e fecha; nada fica como levado', async () => {
    const { sent, onClose } = mount({ stems: EIGHT })
    await click('LEVAR')
    expect(document.activeElement).toBe(btn('CANCELAR'))
    await click('CANCELAR')
    expect(sent[0].o.signal.aborted).toBe(true)
    expect(btn('CANCELANDO').disabled).toBe(true)
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => { sent[0].end({ ok: false, cancelled: true }) })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(readSepPrefs('sep_1').taken).toBeNull()
  })

  it('cancelou tarde demais e ela entrou: a janela diz que está no repertório', async () => {
    const { sent, onClose } = mount()
    await click('LEVAR')
    await click('CANCELAR')
    await act(async () => { sent[0].end({ ok: true }) })
    expect(screen.getByText('Pronto, está no repertório')).toBeTruthy()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('pronto: guarda quais click, voz guia e seções foram, e oferece continuar aqui ou abrir', async () => {
    const { stage, sent, onClose } = mount({ stems: EIGHT, guide: { cues: CUES } })
    await click('LEVAR')
    await act(async () => { sent[0].end({ ok: true }) })
    expect(screen.getByRole('dialog', { name: 'Pronto, está no repertório' })).toBeTruthy()
    expect(screen.getByText('“Porta Aberta” já pode ser tocada no Multitracks. O que você mudar aqui depois não mexe no que está lá.')).toBeTruthy()
    expect(readSepPrefs('sep_1').taken).toEqual({ click: 'click_1.wav', guide: 'voz_guia_1.wav', sections: KEY })
    expect(document.activeElement).toBe(btn('ABRIR O MULTITRACKS'))
    fireEvent.click(btn('CONTINUAR AQUI'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(stage.open).not.toHaveBeenCalled()
    fireEvent.click(btn('ABRIR O MULTITRACKS'))
    expect(stage.open).toHaveBeenCalledWith('sep_1')
  })

  it('a separação que ainda não foi gravada é gravada antes; se não gravar, não vai e diz por quê', async () => {
    const now = vi.fn(async () => false)
    const m = mount({ save: { saved: false, state: 'falhou', now } })
    await click('LEVAR')
    expect(now).toHaveBeenCalledTimes(1)
    expect(m.stage.send).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('Não deu pra guardar a separação, e ela precisa estar guardada pra ir. Confira a internet e tente de novo.')
    now.mockResolvedValueOnce(true)
    await click('TENTAR DE NOVO')
    expect(now).toHaveBeenCalledTimes(2)
    expect(m.stage.send).toHaveBeenCalledTimes(1)
  })

  it('guardando: o estado aparece, e cancelar no meio não leva', async () => {
    let saved: (ok: boolean) => void = () => {}
    const m = mount({ save: { saved: false, now: vi.fn(() => new Promise<boolean>((r) => { saved = r })) } })
    await click('LEVAR')
    expect(screen.getByRole('status').textContent).toBe('Guardando a separação')
    await click('CANCELAR')
    await act(async () => { saved(true) })
    expect(m.stage.send).not.toHaveBeenCalled()
    expect(m.onClose).toHaveBeenCalledTimes(1)
  })

  it('erro: a frase que veio do Multitracks, e Tentar de novo recomeça', async () => {
    const { stage, sent, onClose } = mount()
    await click('LEVAR')
    await act(async () => { sent[0].end({ ok: false, error: { kind: 'sem-espaco', text: 'Não tem espaço no aparelho.' } }) })
    expect(screen.getByRole('dialog', { name: 'Ainda não foi pro Multitracks' })).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Não tem espaço no aparelho.')
    expect(document.activeElement).toBe(btn('TENTAR DE NOVO'))
    await click('TENTAR DE NOVO')
    expect(stage.send).toHaveBeenCalledTimes(2)
    expect(lit()).toBe(0)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await act(async () => { sent[1].fail(new Error('HTTP 500')) })
    expect(screen.getByRole('alert').textContent).toBe('Não deu pra levar agora. Confira a internet e tente de novo.')
    fireEvent.click(btn('FECHAR'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a tela saiu no meio: o que estava baixando para', async () => {
    const { sent } = mount()
    await click('LEVAR')
    cleanup()
    expect(sent[0].o.signal.aborted).toBe(true)
  })
})

describe('aparelho com pouca memória', () => {
  it('solta o áudio da tela quando o palco vai abrir, e traz de volta em CONTINUAR AQUI', async () => {
    memory.now = 'celular'
    const m = mount()
    const { engine } = m.session.tracks
    await click('LEVAR')
    expect(engine.unload).not.toHaveBeenCalled()
    act(() => m.sent[0].o.onLoading())
    expect(engine.unload).toHaveBeenCalledTimes(1)
    await act(async () => { m.sent[0].end({ ok: true }) })
    expect(engine.reload).not.toHaveBeenCalled()
    m.onClose.mockImplementation(() => m.again({}, false))
    await click('CONTINUAR AQUI')
    expect(engine.reload).toHaveBeenCalledTimes(1)
  })

  it('no erro depois de soltar, o áudio volta na hora (uma vez só)', async () => {
    memory.now = 'celular'
    const { session, sent } = mount()
    const { engine } = session.tracks
    await click('LEVAR')
    act(() => sent[0].o.onLoading())
    await act(async () => { sent[0].end({ ok: false, error: { kind: 'grande-demais', text: 'Grande demais.' } }) })
    expect(engine.reload).toHaveBeenCalledTimes(1)
    cleanup()
    expect(engine.reload).toHaveBeenCalledTimes(1)
  })

  it('com memória de sobra, nada é solto', async () => {
    const { session, sent } = mount()
    await click('LEVAR')
    act(() => sent[0].o.onLoading())
    await act(async () => { sent[0].end({ ok: true }) })
    cleanup()
    expect(session.tracks.engine.unload).not.toHaveBeenCalled()
    expect(session.tracks.engine.reload).not.toHaveBeenCalled()
  })
})

describe('já está no repertório', () => {
  const fetchAudio = () => { const f = vi.fn(async () => new Response(new Blob(['som'], { type: 'audio/wav' }))); vi.stubGlobal('fetch', f); return f }

  it('sem mudança, só abre', () => {
    writeSepPrefs('sep_1', { taken: { click: 'click_1.wav', guide: null, sections: KEY } })
    const { stage, onClose } = mount({ stems: [clickTrack(), ...SIX], guide: { cues: CUES } }, true)
    expect(screen.getByRole('dialog', { name: 'Esta música já está no repertório' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'ATUALIZAR NO MULTITRACKS' })).toBeNull()
    fireEvent.click(btn('CONTINUAR AQUI')); expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(btn('ABRIR O MULTITRACKS')); expect(stage.open).toHaveBeenCalledWith('sep_1')
  })

  it('o click mudou aqui: atualizar leva só ele, e a conta do que foi acompanha', async () => {
    writeSepPrefs('sep_1', { taken: { click: 'click_1.wav', guide: 'voz_guia_1.wav', sections: KEY } })
    const fetched = fetchAudio()
    const { stage } = mount({ stems: [clickTrack('click_2.wav', 'blob:local'), guideTrack(), ...SIX], guide: { cues: CUES } }, true)
    expect(screen.getByText('O click mudou aqui depois que ela foi levada. Atualizar troca só isso no Multitracks, sem mexer no volume nem no resto.')).toBeTruthy()
    await click('ATUALIZAR NO MULTITRACKS')
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Pronto, o Multitracks vai usar a versão daqui' })).toBeTruthy())
    expect(fetched).toHaveBeenCalledExactlyOnceWith('blob:local')
    const [id, files] = stage.update.mock.calls[0]
    expect(id).toBe('sep_1')
    expect(files.click).toBeInstanceOf(File)
    expect(files.click!.name).toBe('Metrônomo.wav')
    expect(files).not.toHaveProperty('guide')
    expect(files).not.toHaveProperty('sections')
    expect(readSepPrefs('sep_1').taken).toEqual({ click: 'click_2.wav', guide: 'voz_guia_1.wav', sections: KEY })
    expect(screen.getByText('A música do repertório passa a usar o click daqui. Se ela estiver tocando agora, a troca entra quando parar.')).toBeTruthy()
    expect(btn('ABRIR O MULTITRACKS')).toBeTruthy()
  })

  it('as seções mudaram aqui: vão as de agora, com as que tinham ido antes, sem baixar nada', async () => {
    writeSepPrefs('sep_1', { taken: { click: null, guide: null, sections: KEY } })
    const fetched = fetchAudio()
    const cues = [cue('a', 0, 'Intro'), cue('b', 16, 'Verso 1')]
    const { stage } = mount({ guide: { cues } }, true)
    expect(screen.getByText(/^As seções mudaram aqui depois que ela foi levada\..*Se você já mexeu nas seções no palco, as de lá ficam\.$/)).toBeTruthy()
    await click('ATUALIZAR NO MULTITRACKS')
    await waitFor(() => expect(screen.getByText(/passa a usar as seções daqui/)).toBeTruthy())
    expect(stage.update.mock.calls[0][1]).toEqual({ sections: { to: separationMarkers(cues), from: [KEY] } })
    expect(fetched).not.toHaveBeenCalled()
    expect(readSepPrefs('sep_1').taken).toEqual({ click: null, guide: null, sections: sectionsKey(separationMarkers(cues)) })
  })

  it('foi sem seção nenhuma e agora tem: oferece levar; tirar todas aqui não tira as do palco', () => {
    writeSepPrefs('sep_1', { taken: { click: null, guide: null, sections: '' } })
    mount({ guide: { cues: CUES } }, true)
    expect(btn('ATUALIZAR NO MULTITRACKS')).toBeTruthy()
    cleanup()
    writeSepPrefs('sep_1', { taken: { click: null, guide: null, sections: KEY } })
    mount({ guide: { cues: [] } }, true)
    expect(screen.queryByRole('button', { name: 'ATUALIZAR NO MULTITRACKS' })).toBeNull()
  })

  it('os dois mudaram: vão os dois', async () => {
    writeSepPrefs('sep_1', { taken: { click: null, guide: null, sections: '' } })
    fetchAudio()
    const { stage } = mount({ stems: EIGHT }, true)
    await click('ATUALIZAR NO MULTITRACKS')
    await waitFor(() => expect(stage.update).toHaveBeenCalledTimes(1))
    expect(Object.keys(stage.update.mock.calls[0][1])).toEqual(['click', 'guide'])
    expect(stage.update.mock.calls[0][1].guide!.name).toBe('Voz Guia.wav')
  })

  it('levada antes desta tela: não diz que mudou, mas dá pra trocar', () => {
    mount({ stems: [clickTrack(), ...SIX] }, true)
    expect(screen.getByText('Se quiser, o Multitracks passa a usar o click daqui, sem mexer no volume nem no resto.')).toBeTruthy()
    expect(btn('ATUALIZAR NO MULTITRACKS')).toBeTruthy()
    cleanup()
    // Sem click, voz guia nem seção aqui, não há o que trocar.
    mount({}, true)
    expect(screen.queryByRole('button', { name: 'ATUALIZAR NO MULTITRACKS' })).toBeNull()
  })

  it('não atualizou (ou o arquivo não veio): diz, e tenta de novo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    writeSepPrefs('sep_1', { taken: { click: 'click_0.wav', guide: null, sections: '' } })
    fetchAudio()
    const { stage } = mount({ stems: [clickTrack(), ...SIX] }, true)
    stage.update.mockResolvedValueOnce(false)
    await click('ATUALIZAR NO MULTITRACKS')
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'O Multitracks não foi atualizado' })).toBeTruthy())
    expect(screen.getByRole('alert').textContent).toBe('Não deu pra atualizar agora. Confira a internet e tente de novo.')
    expect(readSepPrefs('sep_1').taken).toEqual({ click: 'click_0.wav', guide: null, sections: '' })
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    await click('TENTAR DE NOVO')
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy())
    expect(stage.update).toHaveBeenCalledTimes(1)
    fetchAudio()
    await click('TENTAR DE NOVO')
    await waitFor(() => expect(screen.getByText('Pronto, o Multitracks vai usar a versão daqui')).toBeTruthy())
  })
})
