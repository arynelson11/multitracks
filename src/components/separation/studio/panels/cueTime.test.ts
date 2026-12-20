// O tempo digitado na lista de marcações. O teclado de números do iPhone não tem os dois-pontos: sem
// eles, os dois últimos números são os segundos.
import { describe, expect, it } from 'vitest'
import { cueTimeText } from './cueTime'

describe('cueTimeText', () => {
  it('com dois-pontos, vale como está', () => {
    expect(cueTimeText('1:05')).toBe('1:05')
    expect(cueTimeText(' 12:30 ')).toBe('12:30')
    expect(cueTimeText('1:05,5')).toBe('1:05,5')
  })

  it('só números: até dois são segundos; com mais, os dois últimos são os segundos', () => {
    expect(cueTimeText('15')).toBe('0:15')
    expect(cueTimeText('65')).toBe('0:65')
    expect(cueTimeText('15,5')).toBe('0:15,5')
    expect(cueTimeText('105')).toBe('1:05')
    expect(cueTimeText('1230')).toBe('12:30')
  })

  it('o que não é tempo não vale (o campo volta ao que era)', () => {
    for (const bad of ['', '  ', 'abc', '1:', ':30', '1:2:3', '-5']) expect(cueTimeText(bad)).toBeNull()
  })
})
