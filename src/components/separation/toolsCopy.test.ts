// Revisão sep-2 M2: o motivo de um erro só aparece na tela quando é uma frase pra quem usa. Código
// HTTP, erro de rede, do servidor ou em inglês vira a frase de reserva (nada técnico na tela).
import { describe, expect, it } from 'vitest'
import {
  CLICK_COPY, CLOUD_COPY, DOWNLOAD_COPY, GUIDE_COPY, KEY_COPY, SEND_COPY, VOICE_COPY, friendlyReason, goingText, withComma,
} from './toolsCopy'
import { PROGRESS_COPY } from '../separator/separatorCopy'

const TRAVESSAO = String.fromCharCode(0x2014)

describe('friendlyReason e as frases de erro', () => {
  it('deixa passar a frase em português pra quem usa', () => {
    for (const ok of ['sem permissão', 'Você chegou no limite de separações deste mês.', 'Sessão expirada. Faça login novamente.', 'Sem faixas para analisar']) {
      expect(friendlyReason(ok)).toBe(ok)
    }
  })

  it('código HTTP, rede, servidor e inglês não aparecem', () => {
    for (const bad of [
      'HTTP 500', 'Falha no upload server-side: HTTP 502', 'Failed to fetch', 'NetworkError when attempting to fetch resource.',
      'Load failed', 'Unable to decode audio data', 'new row violates row-level security policy', 'Unexpected token < in JSON at position 0',
      'TypeError: x is undefined', '', '   ',
    ]) expect(friendlyReason(bad)).toBeNull()
  })

  it('publicar, detectar a voz guia e separar usam a frase de reserva quando o motivo é técnico', () => {
    expect(CLOUD_COPY.error('sem permissão')).toBe('Erro ao salvar: sem permissão')
    expect(CLOUD_COPY.error('HTTP 500')).toBe('Não deu pra salvar agora. Confira a internet e tente de novo.')
    expect(VOICE_COPY.detectError('Sem faixas para analisar')).toBe('Não foi possível analisar a estrutura: Sem faixas para analisar')
    expect(VOICE_COPY.detectError('Unable to decode audio data')).toBe('Não foi possível analisar a estrutura do áudio. Tente de novo.')
    expect(PROGRESS_COPY.processError('Sessão expirada. Faça login novamente.')).toBe('Erro no processamento: Sessão expirada. Faça login novamente.')
    expect(PROGRESS_COPY.processError('Failed to fetch')).toBe('Não deu pra separar agora. Confira a internet e tente de novo.')
    for (const t of [CLOUD_COPY.error('HTTP 500'), VOICE_COPY.detectError('x is undefined'), PROGRESS_COPY.processError('Load failed')]) {
      expect(t).not.toContain(TRAVESSAO)
    }
  })
})

// Painéis e janela da tela da Separação (plano de 2026-12-20): as palavras são as do protótipo aprovado.
describe('o que vai pro Multitracks', () => {
  const FIM = 'no repertório que está aberto no Multitracks, com o volume, o pan e o mudo como estão aqui.'

  it('monta a frase com o que existe, em 2, 4 ou 6 faixas', () => {
    expect(goingText(6, { click: true, guide: true })).toBe(`As 6 faixas, o click e a voz guia entram ${FIM}`)
    expect(goingText(6, { click: true, guide: false })).toBe(`As 6 faixas e o click entram ${FIM}`)
    expect(goingText(4, { click: false, guide: true })).toBe(`As 4 faixas e a voz guia entram ${FIM}`)
    expect(goingText(2, { click: false, guide: false })).toBe(`As 2 faixas entram ${FIM}`)
  })

  it('com uma faixa só, a frase fica no singular', () => {
    expect(goingText(1, { click: false, guide: false })).toBe('A faixa entra no repertório que está aberto no Multitracks, com o volume, o pan e o mudo como estão aqui.')
    expect(goingText(1, { click: true, guide: false })).toBe(`A faixa e o click entram ${FIM}`)
  })

  it('o título leva o nome da música; sem nome, diz esta música', () => {
    expect(SEND_COPY.ask('Porta Aberta')).toBe('Levar “Porta Aberta” pro Multitracks?')
    expect(SEND_COPY.ask('  ')).toBe('Levar esta música pro Multitracks?')
    expect(SEND_COPY.doneText('Porta Aberta')).toBe('“Porta Aberta” já pode ser tocada no Multitracks. O que você mudar aqui depois não mexe no que está lá.')
    expect(SEND_COPY.doneText('')).toBe('Esta música já pode ser tocada no Multitracks. O que você mudar aqui depois não mexe no que está lá.')
  })

  it('a atualização diz só o que mudou', () => {
    expect(SEND_COPY.changed({ click: true, guide: false, known: true })).toBe('O click mudou aqui depois que ela foi levada. Atualizar troca só ele no Multitracks, sem mexer no volume nem no resto.')
    expect(SEND_COPY.changed({ click: false, guide: true, known: true })).toBe('A voz guia mudou aqui depois que ela foi levada. Atualizar troca só ela no Multitracks, sem mexer no volume nem no resto.')
    expect(SEND_COPY.changed({ click: true, guide: true, known: true })).toBe('O click e a voz guia mudaram aqui depois que ela foi levada. Atualizar troca só os dois no Multitracks, sem mexer no volume nem no resto.')
    // Levada antes desta tela existir (ou em outro aparelho): não dá pra dizer que mudou.
    expect(SEND_COPY.changed({ click: true, guide: false, known: false })).toBe('Se quiser, o click daqui pode ir pro lugar do que está no Multitracks, sem mexer no volume nem no resto.')
  })
})

describe('números na tela', () => {
  it('o decimal usa vírgula, e o resto do texto não muda', () => {
    expect(withComma('68.01 BPM medido na faixa Bateria.')).toBe('68,01 BPM medido na faixa Bateria.')
    expect(withComma('68')).toBe('68')
    expect(withComma('Confira o BPM no TAP.')).toBe('Confira o BPM no TAP.')
  })
})

describe('textos dos painéis da Separação', () => {
  /** Todo texto do objeto: as frases prontas e as montadas, com argumentos de exemplo. */
  const all = (o: Record<string, unknown>): string[] => Object.values(o).flatMap((v) => {
    if (typeof v === 'string') return [v]
    return typeof v === 'function' ? [String((v as (...a: unknown[]) => unknown)('Verso 1', 'wav'))] : []
  })

  it('sem travessão e sem "stems" em nenhum', () => {
    const texts = [DOWNLOAD_COPY, GUIDE_COPY, CLICK_COPY, KEY_COPY, SEND_COPY].flatMap((c) => all(c as Record<string, unknown>))
    for (const known of [true, false]) for (const guide of [true, false]) texts.push(SEND_COPY.changed({ click: true, guide, known }), SEND_COPY.updatedText({ click: true, guide, known }))
    texts.push(goingText(6, { click: true, guide: true }))
    expect(texts.length).toBeGreaterThan(60)
    for (const t of texts) {
      expect(t).not.toContain(TRAVESSAO)
      expect(t.toLowerCase()).not.toContain('stem')
    }
  })
})
