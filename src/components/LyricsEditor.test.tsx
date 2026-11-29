// @vitest-environment jsdom
// Letra e cifra na linguagem do palco (Parte 3, faixa C): a janela do palco (tamanho lg) e tudo
// o que o editor fazia (buscar a letra, abas Letra e Cifra, salvar e dizer onde salvou).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { LyricsEditor } from './LyricsEditor'
import { searchLyrics } from '../lib/supabase'
import { openExternalUrl } from '../lib/desktop'
import type { Song } from '../types'
import { oldLanguageClasses } from '../test/psLanguage'

vi.mock('../lib/supabase', () => ({ searchLyrics: vi.fn() }))
vi.mock('../lib/desktop', async (importOriginal) => ({ ...(await importOriginal<typeof import('../lib/desktop')>()), openExternalUrl: vi.fn() }))

const search = vi.mocked(searchLyrics)
const TRAVESSAO = String.fromCharCode(0x2014)

type SaveFn = (songId: string, data: unknown) => Promise<boolean | 'missing'>

const SONG = { id: 's1', name: 'Grande é o Senhor', artist: 'Adhemar de Campos', duration: 240, lyrics: '', chords: 'E  B\nGrande é o Senhor' } as unknown as Song

function abrir(onSave = vi.fn<SaveFn>(async () => true)) {
  const onClose = vi.fn()
  const view = render(<LyricsEditor song={SONG} onSave={onSave} onClose={onClose} />)
  return { onSave, onClose, view }
}

const area = (nome: string) => screen.getByRole('textbox', { name: nome }) as HTMLTextAreaElement
const texto = () => document.body.textContent ?? ''

beforeEach(() => search.mockReset())
afterEach(cleanup)

// O ajuste do tempo da letra sincronizada (2026-11-29, pedido do dono): a 1ª frase cantada num campo
// e os botões de meio segundo deslocam a LRC inteira; o Salvar de sempre grava. LRC inventada.
describe('Letra e cifra: o ajuste do tempo da letra sincronizada', () => {
  const LRC = '[ar:Teste]\n[00:01.00]\n[00:05.00]Primeira frase\n[00:09.50]Segunda frase'
  const SYNC = { ...SONG, lyricsSynced: LRC } as unknown as Song
  const abrirSync = (onSave = vi.fn<SaveFn>(async () => true)) => {
    render(<LyricsEditor song={SYNC} onSave={onSave} onClose={vi.fn()} />)
    return onSave
  }
  const campo = () => screen.getByRole('textbox', { name: '1ª frase em' }) as HTMLInputElement
  const salvo = async (onSave: ReturnType<typeof vi.fn<SaveFn>>) => {
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    return (onSave.mock.calls[0][1] as { lyricsSynced: string }).lyricsSynced
  }

  it('no quadro da versão sincronizada: a 1ª frase cantada, os botões de meio segundo e a ajuda', () => {
    abrirSync()
    expect(campo().value).toBe('0:05')
    expect(screen.getByRole('button', { name: '\u22120,5 s' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '+0,5 s' })).toBeTruthy()
    expect(texto()).toContain('Letra adiantada ou atrasada? Aqui fica o tempo da 1ª linha da letra: veja no TEMPO do palco quando a voz canta essa linha e escreva aqui.')
    expect(texto()).toContain('Versão sincronizada disponível')
  })

  it('+0,5 s desloca a letra inteira e o Salvar de sempre grava', async () => {
    const onSave = abrirSync()
    fireEvent.click(screen.getByRole('button', { name: '+0,5 s' }))
    expect(campo().value).toBe('0:05,5')
    expect(await salvo(onSave)).toBe('[ar:Teste]\n[00:01.50]\n[00:05.50]Primeira frase\n[00:10.00]Segunda frase')
  })

  it('\u22120,5 s adianta a letra meio segundo', async () => {
    const onSave = abrirSync()
    fireEvent.click(screen.getByRole('button', { name: '\u22120,5 s' }))
    expect(campo().value).toBe('0:04,5')
    expect(await salvo(onSave)).toBe('[ar:Teste]\n[00:00.50]\n[00:04.50]Primeira frase\n[00:09.00]Segunda frase')
  })

  it('escrever o tempo da 1ª frase e sair do campo desloca a letra pela diferença', async () => {
    const onSave = abrirSync()
    fireEvent.change(campo(), { target: { value: '0:11' } })
    fireEvent.blur(campo())
    expect(campo().value).toBe('0:11')
    expect(await salvo(onSave)).toBe('[ar:Teste]\n[00:07.00]\n[00:11.00]Primeira frase\n[00:15.50]Segunda frase')
  })

  it('o Enter no campo também vale, e aceita "11,5"', async () => {
    const onSave = abrirSync()
    fireEvent.change(campo(), { target: { value: '11,5' } })
    fireEvent.keyDown(campo(), { key: 'Enter' })
    expect(campo().value).toBe('0:11,5')
    expect(await salvo(onSave)).toBe('[ar:Teste]\n[00:07.50]\n[00:11.50]Primeira frase\n[00:16.00]Segunda frase')
  })

  it('tempo que não dá pra ler volta pro de antes e não mexe na letra', async () => {
    const onSave = abrirSync()
    fireEvent.change(campo(), { target: { value: 'abc' } })
    fireEvent.blur(campo())
    expect(campo().value).toBe('0:05')
    expect(await salvo(onSave)).toBe(LRC)
  })

  // Ruling cifra-m6: a linha vazia (ou só com ♪) vai pra 0:00 e não segura o ajuste; só a linha com
  // texto não passa de 0:00.
  it('a linha vazia vai pra 0:00: com [00:00.00] vazia e a 1ª frase em 0:20, pedir 0:15 vale', async () => {
    const onSave = vi.fn<SaveFn>(async () => true)
    render(<LyricsEditor song={{ ...SONG, lyricsSynced: '[00:00.00]\n[00:20.00]Primeira frase\n[00:24.00]Segunda frase' } as unknown as Song} onSave={onSave} onClose={vi.fn()} />)
    fireEvent.change(campo(), { target: { value: '0:15' } })
    fireEvent.blur(campo())
    expect(campo().value).toBe('0:15')
    expect(await salvo(onSave)).toBe('[00:00.00]\n[00:15.00]Primeira frase\n[00:19.00]Segunda frase')
  })

  it('o \u22120,5 s fica desligado só pela 1ª linha com texto (a menos de 0,5 s); a linha vazia não conta', () => {
    const comMarca = (lrc: string) => {
      cleanup()
      render(<LyricsEditor song={{ ...SONG, lyricsSynced: lrc } as unknown as Song} onSave={vi.fn<SaveFn>(async () => true)} onClose={vi.fn()} />)
      return screen.getByRole('button', { name: '\u22120,5 s' }) as HTMLButtonElement
    }
    expect(comMarca('[00:00.00]\n[00:00.40]Primeira frase').disabled).toBe(true)
    expect(comMarca('[00:00.00]\n[00:00.50]Primeira frase').disabled).toBe(false)
    expect(comMarca('[00:00.40]\n[00:05.00]Primeira frase').disabled).toBe(false)
    expect(comMarca('[00:00.00]Primeira frase').disabled).toBe(true)
    // O +0,5 s continua ligado.
    expect((screen.getByRole('button', { name: '+0,5 s' }) as HTMLButtonElement).disabled).toBe(false)
  })

  // Revisão da cifra, M9b: a região que fala a recusa fica sempre na página (vazia sem frase), pro
  // leitor de tela anunciar quando a frase entra.
  it('a região da frase da recusa fica sempre no quadro, vazia quando não há frase', () => {
    abrirSync()
    const quadro = document.querySelector<HTMLElement>('[data-lyrics-synced]')!
    const regiao = within(quadro).getByRole('status')
    expect(regiao.textContent).toBe('')
    fireEvent.click(screen.getByRole('button', { name: '+0,5 s' }))
    expect(within(quadro).getByRole('status')).toBe(regiao)
  })

  it('o \u22120,5 s que desliga no toque passa o foco pro +0,5 s (o foco não cai na página)', () => {
    render(<LyricsEditor song={{ ...SONG, lyricsSynced: '[00:01.00]Primeira frase\n[00:05.00]Segunda frase' } as unknown as Song} onSave={vi.fn<SaveFn>(async () => true)} onClose={vi.fn()} />)
    const menos = screen.getByRole('button', { name: '\u22120,5 s' }) as HTMLButtonElement
    const mais = screen.getByRole('button', { name: '+0,5 s' })
    // A 1ª frase em 0:01: o primeiro toque leva pra 0:00,5 e o botão continua ligado, com o foco.
    menos.focus()
    fireEvent.click(menos)
    expect(menos.disabled).toBe(false)
    expect(document.activeElement).toBe(menos)
    // O segundo leva a 0:00 exato: o botão desliga e o foco vai pro +0,5 s.
    fireEvent.click(menos)
    expect(menos.disabled).toBe(true)
    expect(document.activeElement).toBe(mais)
  })

  it('sem a versão sincronizada, não tem o ajuste', () => {
    abrir()
    expect(screen.queryByRole('textbox', { name: '1ª frase em' })).toBeNull()
  })
})

describe('Letra e cifra: nada some', () => {
  it('é a janela do palco com o nome da música e fecha no X', () => {
    const { onClose } = abrir()
    expect(screen.getByRole('dialog', { name: 'Letra e cifra' })).toBeTruthy()
    expect(texto()).toContain('Grande é o Senhor')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('busca: manda artista, nome e duração; preenche a letra e avisa a sincronizada', async () => {
    search.mockResolvedValue({ plain: 'Grande é o Senhor\ne mui digno de louvor', synced: '[00:01.00]Grande', source: 'LRCLIB' })
    abrir()
    const artista = screen.getByRole('textbox', { name: 'Artista (para a busca)' }) as HTMLInputElement
    expect(artista.value).toBe('Adhemar de Campos')
    fireEvent.change(artista, { target: { value: 'Adhemar' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Buscar letra' })) })
    expect(search).toHaveBeenCalledWith('Adhemar', 'Grande é o Senhor', 240)
    expect(area('Letra').value).toBe('Grande é o Senhor\ne mui digno de louvor')
    expect(texto()).toContain('Letra encontrada via LRCLIB (sincronizada).')
    expect(texto()).toContain('Versão sincronizada disponível')
  })

  it('busca sem resultado e com falha dizem o que fazer', async () => {
    search.mockResolvedValueOnce(null)
    abrir()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Buscar letra' })) })
    expect(texto()).toContain('Nenhuma letra encontrada.')
    search.mockRejectedValueOnce(new Error('rede'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Buscar letra' })) })
    expect(texto()).toContain('Falha na busca.')
  })

  it('abas Letra e Cifra trocam a área e guardam o texto de cada uma', () => {
    abrir()
    const letra = screen.getByRole('tab', { name: 'Letra' })
    expect(letra.getAttribute('aria-selected')).toBe('true')
    fireEvent.change(area('Letra'), { target: { value: 'minha letra' } })
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
    expect(screen.queryByRole('textbox', { name: 'Letra' })).toBeNull()
    expect(area('Cifra').value).toBe('E  B\nGrande é o Senhor')
    expect(area('Cifra').getAttribute('wrap')).toBe('off')
    fireEvent.change(area('Cifra'), { target: { value: 'A  D' } })
    fireEvent.click(letra)
    expect(area('Letra').value).toBe('minha letra')
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
    expect(area('Cifra').value).toBe('A  D')
  })

  it('Salvar manda o que está nas áreas (vazio vira nulo) e diz onde salvou', async () => {
    const onSave = vi.fn<SaveFn>(async () => true)
    abrir(onSave)
    fireEvent.change(area('Letra'), { target: { value: '   ' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    expect(onSave).toHaveBeenCalledWith('s1', { lyrics: null, lyricsSynced: null, chords: 'E  B\nGrande é o Senhor' })
    expect(texto()).toContain('Salvo na nuvem e no aparelho.')
    onSave.mockResolvedValueOnce(false)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    expect(texto()).toContain('Salvo só no aparelho')
    onSave.mockRejectedValueOnce(new Error('x'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    expect(texto()).toContain('Erro ao salvar.')
  })
})

// A cifra acompanha o TOM do app (v1.4.31): o editor diz em que tom a cifra está (a linha "Tom:" dela
// ou, sem ela, o tom original da música), e trocar escreve a linha "Tom:" no topo. Cifra inventada.
describe('Letra e cifra: o tom da cifra', () => {
  const abrirCifra = (song: Partial<Song>, onSave = vi.fn<SaveFn>(async () => true)) => {
    render(<LyricsEditor song={{ ...SONG, ...song } as unknown as Song} onSave={onSave} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
    return onSave
  }
  const tom = () => screen.getByRole('combobox', { name: 'A cifra está em' }) as HTMLSelectElement

  it('sem a linha "Tom:", mostra o tom original da música, com a ajuda', () => {
    abrirCifra({ originalKey: 'E', chords: 'E  B\nUma frase inventada' })
    expect(tom().value).toBe('E')
    expect(texto()).toContain('Cole a cifra no tom em que ela está; o app muda pro tom que o palco toca.')
    expect(tom().getAttribute('aria-describedby')).toBeTruthy()
    const [ajuda, palco] = (tom().getAttribute('aria-describedby') ?? '').split(' ')
    expect(document.getElementById(ajuda)?.textContent).toBe('Cole a cifra no tom em que ela está; o app muda pro tom que o palco toca.')
    expect(document.getElementById(palco)?.textContent).toBe('O palco toca em E.')
  })

  it('com a linha "Tom:", vale o tom dela; os 12 maiores e os 12 menores na lista', () => {
    abrirCifra({ originalKey: 'E', chords: 'Tom: C#m\n\nC#m  A\nUma frase inventada' })
    expect(tom().value).toBe('C#m')
    const opcoes = [...tom().options].map((o) => o.value)
    expect(opcoes).toContain('C#')
    expect(opcoes).toContain('F#')
    expect(opcoes).not.toContain('Db')
    expect(opcoes).toContain('Bbm')
    expect(opcoes).toHaveLength(24)
  })

  it('o tom escrito de outro jeito aparece pelo nome da lista (A# vira Bb)', () => {
    abrirCifra({ originalKey: 'A#', chords: 'Bb  F' })
    expect(tom().value).toBe('Bb')
  })

  it('sem tom nenhum, a lista pede pra escolher', () => {
    abrirCifra({ originalKey: undefined, chords: 'E  B' })
    expect(tom().value).toBe('')
    expect(tom().options[0].textContent).toBe('Escolha o tom')
  })

  it('trocar põe a linha "Tom:" no topo, ou troca a que já existe, e o Salvar grava', async () => {
    const onSave = abrirCifra({ originalKey: 'E', chords: 'E  B\nUma frase inventada' })
    fireEvent.change(tom(), { target: { value: 'G' } })
    expect(area('Cifra').value).toBe('Tom: G\nE  B\nUma frase inventada')
    expect(tom().value).toBe('G')
    fireEvent.change(tom(), { target: { value: 'D' } })
    expect(area('Cifra').value).toBe('Tom: D\nE  B\nUma frase inventada')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    expect((onSave.mock.calls[0][1] as { chords: string }).chords).toBe('Tom: D\nE  B\nUma frase inventada')
  })

  // Revisão da cifra, M8: com a cifra vazia, o campo fica desligado (não escreve "Tom: X" sozinho).
  it('com a cifra vazia, o "A cifra está em" fica desligado; com texto, liga', () => {
    abrirCifra({ originalKey: 'E', chords: '' })
    expect(tom().disabled).toBe(true)
    fireEvent.change(area('Cifra'), { target: { value: 'E  B' } })
    expect(tom().disabled).toBe(false)
    fireEvent.change(area('Cifra'), { target: { value: '   \n ' } })
    expect(tom().disabled).toBe(true)
  })

  // Observação da revisão da cifra: ao lado, o tom que o palco toca (o original mais o TOM), pra conferir.
  it('ao lado, "O palco toca em X": o tom original mais o TOM, no nome da cifra', () => {
    render(<LyricsEditor song={{ ...SONG, originalKey: 'E', chords: 'E  B' } as unknown as Song} stagePitch={2} onSave={vi.fn<SaveFn>(async () => true)} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
    expect(texto()).toContain('O palco toca em F#.')
    // A cifra em C#m numa música em C#, com o TOM em +1: Dm.
    cleanup()
    render(<LyricsEditor song={{ ...SONG, originalKey: 'C#', chords: 'Tom: C#m\nC#m  A' } as unknown as Song} stagePitch={1} onSave={vi.fn<SaveFn>(async () => true)} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
    expect(texto()).toContain('O palco toca em Dm.')
    expect(tom().getAttribute('aria-describedby')?.split(' ')).toHaveLength(2)
  })

  it('sem o TOM do palco, vale o tom original; sem tom nenhum, a frase não aparece', () => {
    abrirCifra({ originalKey: 'E', chords: 'E  B' })
    expect(texto()).toContain('O palco toca em E.')
    cleanup()
    abrirCifra({ originalKey: undefined, chords: 'E  B' })
    expect(texto()).not.toContain('O palco toca em')
  })

  it('a cifra digitada com outra linha "Tom:" muda o tom mostrado', () => {
    abrirCifra({ originalKey: 'E', chords: '' })
    fireEvent.change(area('Cifra'), { target: { value: 'Tom: F\nF  C' } })
    expect(tom().value).toBe('F')
  })
})

// "Procurar a cifra" (v1.4.31): abre no navegador do sistema a busca da cifra no Cifra Club; o app não
// copia nada. Nomes inventados.
describe('Letra e cifra: Procurar a cifra', () => {
  const abrirCifra = (song: Partial<Song>) => {
    render(<LyricsEditor song={{ ...SONG, ...song } as unknown as Song} onSave={vi.fn<SaveFn>(async () => true)} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
  }
  const procurar = () => screen.getByRole('button', { name: 'Procurar a cifra' })
  const busca = (q: string) => 'https://www.google.com/search?q=' + encodeURIComponent(q)

  beforeEach(() => vi.mocked(openExternalUrl).mockClear())

  it('na aba Cifra, o botão e a ajuda ao lado', () => {
    abrirCifra({ name: 'Canção de Teste', artist: 'Grupo Inventado' })
    expect(procurar()).toBeTruthy()
    expect(texto()).toContain('Abra a cifra, escolha o tom, copie e cole aqui.')
    // Na aba Letra o botão não aparece.
    fireEvent.click(screen.getByRole('tab', { name: 'Letra' }))
    expect(screen.queryByRole('button', { name: 'Procurar a cifra' })).toBeNull()
  })

  it('abre a busca pelo título e pelo artista, no navegador do sistema', () => {
    abrirCifra({ name: 'Canção de Teste', artist: 'Grupo Inventado' })
    fireEvent.click(procurar())
    expect(openExternalUrl).toHaveBeenCalledWith(busca('Canção de Teste Grupo Inventado cifra site:cifraclub.com.br'))
  })

  it('vale o artista do campo da busca; sem artista, só o título', () => {
    abrirCifra({ name: 'Canção de Teste', artist: 'Grupo Inventado' })
    fireEvent.change(screen.getByRole('textbox', { name: 'Artista (para a busca)' }), { target: { value: 'Outro Grupo' } })
    fireEvent.click(procurar())
    expect(openExternalUrl).toHaveBeenLastCalledWith(busca('Canção de Teste Outro Grupo cifra site:cifraclub.com.br'))
    fireEvent.change(screen.getByRole('textbox', { name: 'Artista (para a busca)' }), { target: { value: '' } })
    fireEvent.click(procurar())
    expect(openExternalUrl).toHaveBeenLastCalledWith(busca('Canção de Teste cifra site:cifraclub.com.br'))
  })
})

// Revisão macro BC (BC2-I1, BC2-M8): o Esc e o toque fora não jogam fora o que foi digitado e não salvo.
describe('Letra e cifra: Esc e toque fora com texto não salvo', () => {
  const esc = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', code: 'Escape' })
  const toqueFora = () => {
    const camada = screen.getByRole('dialog').parentElement as HTMLElement
    fireEvent.pointerDown(camada)
    fireEvent.click(camada)
  }

  it('sem mudança, Esc fecha e o toque fora também', () => {
    const { onClose } = abrir()
    esc()
    expect(onClose).toHaveBeenCalledTimes(1)
    toqueFora()
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('com a letra digitada, Esc e toque fora não fecham; o X fecha', () => {
    const { onClose } = abrir()
    fireEvent.change(area('Letra'), { target: { value: 'Grande é o Senhor' } })
    area('Letra').focus()
    esc()
    toqueFora()
    expect(onClose).not.toHaveBeenCalled()
    expect(area('Letra').value).toBe('Grande é o Senhor')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('com a cifra mudada, ou a letra achada na busca, Esc não fecha', async () => {
    search.mockResolvedValue({ plain: 'achou', synced: null, source: 'LRCLIB' })
    const { onClose } = abrir()
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
    fireEvent.change(area('Cifra'), { target: { value: 'A  E' } })
    esc()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.change(area('Cifra'), { target: { value: 'E  B\nGrande é o Senhor' } })
    esc()
    expect(onClose).toHaveBeenCalledTimes(1)
    cleanup()
    const outro = abrir()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Buscar letra' })) })
    esc()
    expect(outro.onClose).not.toHaveBeenCalled()
  })

  it('depois de salvar, Esc fecha de novo; se o salvar falhou, não', async () => {
    const onSave = vi.fn<SaveFn>(async () => true)
    const { onClose } = abrir(onSave)
    fireEvent.change(area('Letra'), { target: { value: 'nova' } })
    onSave.mockRejectedValueOnce(new Error('x'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    esc()
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    esc()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

// Manutenção (2026-11-27): a música ativa muda com o editor aberto (o operador troca, o AUTO passa
// pra próxima, a banda escolhe pelo celular). O editor guarda a música de quando abriu e grava nela.
describe('Letra e cifra: a música muda com o editor aberto', () => {
  const OUTRA = { id: 's2', name: 'Aclame ao Senhor', artist: 'Diante do Trono', duration: 300, lyrics: 'letra da outra', chords: '' } as unknown as Song

  it('Salvar grava na música de quando abriu, não na que ficou ativa', async () => {
    const { onSave, onClose, view } = abrir()
    fireEvent.change(area('Letra'), { target: { value: 'letra nova da primeira' } })
    // O App passa a música ativa de agora: a outra.
    view.rerender(<LyricsEditor song={OUTRA} onSave={onSave} onClose={onClose} />)
    expect(texto()).toContain('Grande é o Senhor')
    expect(texto()).not.toContain('Aclame ao Senhor')
    expect(area('Letra').value).toBe('letra nova da primeira')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0]).toBe('s1')
    expect(onSave.mock.calls[0][1]).toEqual({ lyrics: 'letra nova da primeira', lyricsSynced: null, chords: 'E  B\nGrande é o Senhor' })
  })

  it('a busca continua sendo da música de quando abriu', async () => {
    search.mockResolvedValue(null)
    const { onSave, onClose, view } = abrir()
    view.rerender(<LyricsEditor song={OUTRA} onSave={onSave} onClose={onClose} />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Buscar letra' })) })
    expect(search).toHaveBeenCalledWith('Adhemar de Campos', 'Grande é o Senhor', 240)
  })

  it('a música saiu do repertório: avisa na janela, o Salvar desliga e nada é gravado', async () => {
    const { onSave, onClose, view } = abrir()
    fireEvent.change(area('Letra'), { target: { value: 'texto que não pode ir pra outra' } })
    view.rerender(<LyricsEditor song={SONG} songInPlaylist={false} onSave={onSave} onClose={onClose} />)
    expect(screen.getByRole('alert').textContent).toContain('Esta música saiu do repertório')
    const salvar = screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement
    expect(salvar.disabled).toBe(true)
    await act(async () => { fireEvent.click(salvar) })
    expect(onSave).not.toHaveBeenCalled()
    // O texto fica na área (dá pra copiar) e o Esc não joga fora (há texto não salvo).
    area('Letra').focus()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', code: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(area('Letra').value).toBe('texto que não pode ir pra outra')
    // Voltou pro repertório: o Salvar volta.
    view.rerender(<LyricsEditor song={SONG} songInPlaylist onSave={onSave} onClose={onClose} />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('o App respondeu que a música saiu na hora de gravar: avisa e continua com alteração', async () => {
    const onSave = vi.fn<SaveFn>(async () => 'missing')
    const { onClose } = abrir(onSave)
    fireEvent.change(area('Letra'), { target: { value: 'nova' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Salvar' })) })
    expect(texto()).toContain('Esta música saiu do repertório')
    expect(texto()).not.toContain('Salvo')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', code: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})

// Revisão das telas (I1 na letra): o Salvar desligado (salvando, ou a música que saiu do repertório)
// não pode ficar com o foco, senão ele cai no body (Chromium) e as teclas chegam ao palco antigo.
describe('Letra e cifra: o foco no Salvar', () => {
  const dialogo = () => screen.getByRole('dialog', { name: 'Letra e cifra' })
  const salvar = () => screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement

  it('salvando, o foco vai do Salvar pra janela e volta pro Salvar no fim', async () => {
    let soltar!: (v: boolean) => void
    const onSave = vi.fn<SaveFn>(() => new Promise((r) => { soltar = r }))
    abrir(onSave)
    fireEvent.change(area('Letra'), { target: { value: 'nova' } })
    salvar().focus()
    await act(async () => { fireEvent.click(salvar()) })
    expect(document.activeElement).toBe(dialogo())
    ;(document.activeElement as HTMLElement).blur()
    await act(async () => { soltar(true) })
    expect(document.activeElement).toBe(salvar())
  })

  it("o App respondeu 'missing': o Salvar fica desligado e o foco fica na janela", async () => {
    const onSave = vi.fn<SaveFn>(async () => 'missing')
    abrir(onSave)
    fireEvent.change(area('Letra'), { target: { value: 'nova' } })
    salvar().focus()
    await act(async () => { fireEvent.click(salvar()) })
    expect(salvar().disabled).toBe(true)
    expect(document.activeElement).toBe(dialogo())
  })

  it('buscando a letra, o foco do Buscar letra vai pra janela e volta pra ele no fim', async () => {
    let soltar!: (v: null) => void
    // Once: o beforeEach devolve o mock, e o vitest chama ele no fim do teste (como limpeza).
    search.mockImplementationOnce(() => new Promise((r) => { soltar = r }))
    abrir()
    const buscar = () => screen.getByRole('button', { name: 'Buscar letra' }) as HTMLButtonElement
    buscar().focus()
    await act(async () => { fireEvent.click(buscar()) })
    expect(document.activeElement).toBe(dialogo())
    ;(document.activeElement as HTMLElement).blur()
    await act(async () => { soltar(null) })
    expect(document.activeElement).toBe(buscar())
  })

  // Re-revisão das telas (N1, o mesmo ajudante dos pads): quem está na área de texto fica nela.
  it('com o foco na área da letra, salvar não tira o foco dela', async () => {
    let soltar!: (v: boolean) => void
    const onSave = vi.fn<SaveFn>(() => new Promise((r) => { soltar = r }))
    abrir(onSave)
    fireEvent.change(area('Letra'), { target: { value: 'nova' } })
    area('Letra').focus()
    await act(async () => { fireEvent.click(salvar()) })
    expect(document.activeElement).toBe(area('Letra'))
    await act(async () => { soltar(true) })
    expect(document.activeElement).toBe(area('Letra'))
  })

  it('a música sai do repertório com o foco no Salvar: o foco vai pra janela', () => {
    const { onSave, onClose, view } = abrir()
    salvar().focus()
    view.rerender(<LyricsEditor song={SONG} songInPlaylist={false} onSave={onSave} onClose={onClose} />)
    expect(salvar().disabled).toBe(true)
    expect(document.activeElement).toBe(dialogo())
  })
})

describe('Letra e cifra: linguagem do palco', () => {
  it('só classes da linguagem nova, sem travessão nem emoji', async () => {
    search.mockResolvedValue({ plain: 'x', synced: '[00:01.00]x', source: 'LRCLIB' })
    abrir()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Buscar letra' })) })
    fireEvent.click(screen.getByRole('tab', { name: 'Cifra' }))
    expect(oldLanguageClasses(document.body)).toEqual([])
    fireEvent.click(screen.getByRole('tab', { name: 'Letra' }))
    expect(oldLanguageClasses(document.body)).toEqual([])
    expect(texto()).not.toContain(TRAVESSAO)
    expect(texto()).not.toMatch(/[☁✓]/)
  })
})
