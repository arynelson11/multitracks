// Os textos da junção por família no palco (T4): a frase do EDITAR CANAIS diz o aparelho pela
// plataforma (iPad, celular ou tablet), sem travessão.
import { describe, expect, it } from 'vitest'
import { CRASHED_NOTE, FAMILY_MIXER_NOTE, FAMILY_PREPARING_NOTE, familyDeviceFor, familyEditNote, heldNote, RETRY_HELD_LABEL, TOO_BIG_NOTE } from './familyCopy'

const TRAVESSAO = String.fromCharCode(0x2014)

const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const IPAD_CLASSIC = 'Mozilla/5.0 (iPad; CPU OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const ANDROID_PHONE = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const ANDROID_TABLET = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

describe('textos da junção por família', () => {
  it('o aparelho pela plataforma: iPad, celular ou tablet; nulo no computador', () => {
    expect(familyDeviceFor(IPAD_AS_MAC, 5)).toBe('iPad')
    expect(familyDeviceFor(IPAD_CLASSIC, 5)).toBe('iPad')
    expect(familyDeviceFor(IPHONE, 5)).toBe('celular')
    expect(familyDeviceFor(ANDROID_PHONE, 5)).toBe('celular')
    expect(familyDeviceFor(ANDROID_TABLET, 10)).toBe('tablet')
    expect(familyDeviceFor(MAC_CHROME, 0)).toBe(null)
    // O iPhone em "Solicitar site para computador" (T5): o lado menor da tela diz que é celular.
    expect(familyDeviceFor(IPAD_AS_MAC, 5, 390)).toBe('celular')
    expect(familyDeviceFor(IPAD_AS_MAC, 5, 810)).toBe('iPad')
  })

  it('a frase do EDITAR CANAIS em cada aparelho', () => {
    expect(familyEditNote('iPad')).toBe('No iPad as faixas ficam juntas por família pra caber na memória. Pra editar faixa por faixa, use o computador.')
    expect(familyEditNote('celular')).toBe('No celular as faixas ficam juntas por família pra caber na memória. Pra editar faixa por faixa, use o computador.')
    expect(familyEditNote('tablet')).toBe('No tablet as faixas ficam juntas por família pra caber na memória. Pra editar faixa por faixa, use o computador.')
    expect(familyEditNote(null)).toBe('Neste aparelho as faixas ficam juntas por família pra caber na memória. Pra editar faixa por faixa, use o computador.')
  })

  it('a linha do mixer e a do preparo, sem travessão', () => {
    expect(FAMILY_MIXER_NOTE).toBe('Faixas juntas por família pra caber na memória deste aparelho.')
    expect(FAMILY_PREPARING_NOTE).toBe('Preparando as multitracks...')
    for (const t of [FAMILY_MIXER_NOTE, FAMILY_PREPARING_NOTE, familyEditNote('iPad'), familyEditNote(null)]) expect(t).not.toContain(TRAVESSAO)
  })
})

describe('avisos da música que não abre no aparelho (T5)', () => {
  it('grande demais e a que caiu da última vez, sem travessão', () => {
    expect(heldNote('grande')).toBe('Essa música é grande demais pra este aparelho. No computador ela abre normal.')
    expect(heldNote('caiu')).toBe('Essa música não coube na memória deste aparelho da última vez.')
    expect(RETRY_HELD_LABEL).toBe('Tentar abrir')
    for (const t of [TOO_BIG_NOTE, CRASHED_NOTE, RETRY_HELD_LABEL]) expect(t).not.toContain(TRAVESSAO)
  })
})
