// O ajuste do tempo da letra sincronizada (2026-11-29, pedido do dono pra "A Boa Parte"): a LRC
// inteira anda junto. LRC inventada, nunca letra de verdade.
import { describe, expect, it } from 'vitest'
import { firstSungTime, formatTimeInput, parseTimeInput, shiftLrc } from './lyricsShift'

describe('shiftLrc', () => {
  it('soma o deslocamento em todos os tempos, também com várias marcas na linha, no formato mm:ss.xx', () => {
    const lrc = '[ar:Artista Teste]\n[ti:Música Teste]\n[00:05.20] Linha um\n[00:59.90]Linha dois\n[01:02.12][01:30.00] Repete'
    expect(shiftLrc(lrc, 10)).toBe('[ar:Artista Teste]\n[ti:Música Teste]\n[00:15.20] Linha um\n[01:09.90]Linha dois\n[01:12.12][01:40.00] Repete')
  })

  // Revisão da v1.4.30 (minor): antes o tempo negativo virava 0 e juntava as frases em 0:00. Ruling
  // cifra-m6: o deslocamento que levaria alguma linha COM TEXTO pra antes de 0:00 é recusado (nulo);
  // as linhas vazias ou só com "♪" vão pra 0.
  it('o deslocamento que levaria alguma linha com texto pra antes de 0:00 é recusado (nulo)', () => {
    expect(shiftLrc('[00:02.00]Um\n[00:10.50]Dois', -5)).toBeNull()
    // A linha com texto mais cedo não precisa ser a primeira linha.
    expect(shiftLrc('[00:05.00]Um\n[00:01.00]Antes', -2)).toBeNull()
    // Várias marcas na mesma linha: conta a mais cedo.
    expect(shiftLrc('[00:08.00][00:01.00]Repete', -2)).toBeNull()
  })

  it('a linha vazia ou só com ♪ vai pra 0:00 e não segura o deslocamento', () => {
    expect(shiftLrc('[00:00.00]\n[00:20.00]Primeira frase', -5)).toBe('[00:00.00]\n[00:15.00]Primeira frase')
    expect(shiftLrc('[00:03.00]\u266a\n[00:10.00]Um', -5)).toBe('[00:00.00]\u266a\n[00:05.00]Um')
    expect(shiftLrc('[00:00.49]\n[00:05.00]Um', -0.5)).toBe('[00:00.00]\n[00:04.50]Um')
  })

  it('chegar a 0:00 exato pode', () => {
    expect(shiftLrc('[00:02.00]Um\n[00:10.50]Dois', -2)).toBe('[00:00.00]Um\n[00:08.50]Dois')
    expect(shiftLrc('[00:00.50]Um\n[00:05.00]Dois', -0.5)).toBe('[00:00.00]Um\n[00:04.50]Dois')
  })

  it('marca sem fração e com milésimos sai em centésimos; linha sem texto e sem marca fica igual', () => {
    expect(shiftLrc('[00:12]Um\n[00:05.123]Dois\n[00:20.00]\nsem marca', 0.5)).toBe('[00:12.50]Um\n[00:05.62]Dois\n[00:20.50]\nsem marca')
  })

  it('deslocamento zero ou LRC vazia não mudam nada', () => {
    expect(shiftLrc('[00:05.20]Um', 0)).toBe('[00:05.20]Um')
    expect(shiftLrc('', 3)).toBe('')
  })
})

describe('firstSungTime', () => {
  it('o tempo da 1ª linha com texto, pulando as vazias e as sem letra (só a nota musical)', () => {
    expect(firstSungTime('[ti:Teste]\n[00:00.00]\n[00:03.00]♪\n[00:11.50]Primeira frase\n[00:15.00]Segunda')).toBe(11.5)
  })

  it('sem frase com texto, nulo', () => {
    expect(firstSungTime('[00:01.00]\n[ar:Alguém]')).toBeNull()
    expect(firstSungTime('')).toBeNull()
  })
})

describe('parseTimeInput e formatTimeInput (o campo "1ª frase em")', () => {
  it.each([
    ['0:11', 11], ['0:11,5', 11.5], ['11', 11], ['11,5', 11.5], ['1:02.25', 62.25], [' 0:09 ', 9], ['2:00', 120],
  ])('lê %s como %s s', (raw, s) => {
    expect(parseTimeInput(raw)).toBe(s)
  })

  it.each([[''], ['abc'], ['1:75'], ['-3'], ['1:2:3'], ['0:1a']])('recusa %s', (raw) => {
    expect(parseTimeInput(raw)).toBeNull()
  })

  it('escreve m:ss com a vírgula só quando há fração', () => {
    expect(formatTimeInput(11)).toBe('0:11')
    expect(formatTimeInput(11.5)).toBe('0:11,5')
    expect(formatTimeInput(62.25)).toBe('1:02,25')
    expect(formatTimeInput(0)).toBe('0:00')
  })
})
