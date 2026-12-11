// A tabela das famílias que juntam no perfil de pouca memória (T1): as 7 chaves, a família de cada
// faixa pelo channelFamily (papel manual e nome do usuário valem), Click e Guia sempre sozinhos e a
// família de uma faixa só sem grupo. A tabela tem de bater com as classes de cor do mixer.
import { describe, expect, it } from 'vitest'
import { channelFamily, FAMILY_COLOR, resolveChannelRole, type ChannelFamily, type ChannelIdentity } from './channelNames'
import { GROUPS, groupChannelId, groupKeyFor, groupMemberOf, isGroupChannelId, planGroups, type GroupKey } from './familyGroups'

// Como a montagem lê cada faixa: a família e o papel pelas regras do mixer (groupMemberOf, T3).
const member = groupMemberOf
const keyOf = (ch: ChannelIdentity) => {
  const m = member(ch)
  return groupKeyFor(m.family, m.role)
}
const track = (id: string, name: string, extra: Partial<ChannelIdentity> = {}): ChannelIdentity => ({ id, name, ...extra })

const ALL_FAMILIES = Object.keys(FAMILY_COLOR) as ChannelFamily[]

describe('GROUPS', () => {
  it('tem as 7 chaves, na ordem, com o nome de tela e as famílias de cada uma', () => {
    expect(GROUPS).toEqual({
      bateria: { label: 'Bateria', families: ['bateria', 'percussao'] },
      baixo: { label: 'Baixo', families: ['baixo', 'synthBass'] },
      violoes: { label: 'Violões', families: ['violao'] },
      guitarras: { label: 'Guitarras', families: ['guitarra'] },
      teclados: { label: 'Teclados', families: ['teclado', 'piano', 'pad', 'ambiencia'] },
      vozes: { label: 'Vozes', families: ['vocal', 'backing'] },
      outros: { label: 'Outros', families: ['desconhecido'] },
    })
    expect(Object.keys(GROUPS)).toEqual(['bateria', 'baixo', 'violoes', 'guitarras', 'teclados', 'vozes', 'outros'])
  })

  it('cada família do código, fora Click e Guia, está em exatamente um grupo', () => {
    for (const family of ALL_FAMILIES) {
      const owners = Object.values(GROUPS).filter((g) => g.families.includes(family))
      expect(owners, family).toHaveLength(family === 'click' || family === 'guia' ? 0 : 1)
    }
  })

  it('bate com as classes de FAMILY_COLOR: mesma cor, mesmo grupo; cor diferente, grupo diferente', () => {
    const groupOf = (f: ChannelFamily) => groupKeyFor(f, 'normal')
    for (const a of ALL_FAMILIES) {
      for (const b of ALL_FAMILIES) {
        if (a === b) continue
        const sameColor = FAMILY_COLOR[a] === FAMILY_COLOR[b]
        // Click e Guia não têm grupo: a cor deles não pode ser a de mais ninguém.
        const sameGroup = groupOf(a) !== null && groupOf(a) === groupOf(b)
        expect(sameGroup, `${a} e ${b}`).toBe(sameColor)
      }
    }
  })

  it('o nome de cada grupo é reconhecido pelo channelNames como uma família dele, com papel Normal', () => {
    for (const [key, group] of Object.entries(GROUPS) as [GroupKey, (typeof GROUPS)[GroupKey]][]) {
      const ch = track(`g-${key}`, group.label)
      expect(resolveChannelRole(ch), group.label).toBe('normal')
      expect(group.families, group.label).toContain(channelFamily(ch))
      expect(keyOf(ch), group.label).toBe(key)
    }
  })
})

describe('groupMemberOf (T3)', () => {
  it('a família pelo channelFamily e o papel pelo resolveChannelRole, com o papel manual e o nome do usuário', () => {
    expect(groupMemberOf({ id: 'a', name: 'BASS_1' })).toEqual({ id: 'a', family: 'baixo', role: 'normal' })
    expect(groupMemberOf({ id: 'b', name: 'CLICK 13' })).toEqual({ id: 'b', family: 'click', role: 'click' })
    expect(groupMemberOf({ id: 'c', name: 'Faixa 7', customName: 'Contralto' })).toEqual({ id: 'c', family: 'backing', role: 'normal' })
    expect(groupMemberOf({ id: 'd', name: 'BASS_1', role: 'guide' })).toEqual({ id: 'd', family: 'guia', role: 'guide' })
    const ch = { id: 'e', name: 'Strings Hi', srcIdx: 4 }
    expect(groupMemberOf(ch)).toEqual({ id: 'e', family: channelFamily(ch), role: resolveChannelRole(ch) })
  })
})

describe('groupKeyFor', () => {
  it('Click e Guia ficam sempre fora de grupo, pelo papel ou pela família', () => {
    expect(groupKeyFor('click', 'click')).toBeNull()
    expect(groupKeyFor('guia', 'guide')).toBeNull()
    // O papel manual vence a família do nome.
    expect(groupKeyFor('bateria', 'click')).toBeNull()
    expect(groupKeyFor('vocal', 'guide')).toBeNull()
    // Família de papel com papel Normal (entrada fora do channelFamily): na dúvida, não junta.
    expect(groupKeyFor('click', 'normal')).toBeNull()
    expect(groupKeyFor('guia', 'normal')).toBeNull()
  })

  it('cada família vai pro grupo dela', () => {
    const expected: Record<Exclude<ChannelFamily, 'click' | 'guia'>, GroupKey> = {
      bateria: 'bateria', percussao: 'bateria', baixo: 'baixo', synthBass: 'baixo', violao: 'violoes',
      guitarra: 'guitarras', teclado: 'teclados', piano: 'teclados', pad: 'teclados', ambiencia: 'teclados',
      vocal: 'vozes', backing: 'vozes', desconhecido: 'outros',
    }
    for (const [family, key] of Object.entries(expected) as [ChannelFamily, GroupKey][]) {
      expect(groupKeyFor(family, 'normal'), family).toBe(key)
    }
  })

  it('pela família do channelFamily: vozes do coro, Strings e FX, peças e loops', () => {
    expect(keyOf(track('1', 'Soprano.wav'))).toBe('vozes')
    expect(keyOf(track('2', 'Contralto.wav'))).toBe('vozes')
    expect(keyOf(track('3', 'Tenor 2.wav'))).toBe('vozes')
    expect(keyOf(track('4', 'BV.wav'))).toBe('vozes')
    expect(keyOf(track('5', 'Strings.wav'))).toBe('teclados')
    expect(keyOf(track('6', 'FX.wav'))).toBe('teclados')
    expect(keyOf(track('7', 'Orquestra.wav'))).toBe('teclados')
    expect(keyOf(track('8', 'Pad.wav'))).toBe('teclados')
    expect(keyOf(track('9', 'Ambiencia.wav'))).toBe('teclados')
    expect(keyOf(track('10', 'Piano.wav'))).toBe('teclados')
    expect(keyOf(track('11', 'Synth Bass.wav'))).toBe('baixo')
    expect(keyOf(track('12', 'Percussao.wav'))).toBe('bateria')
    expect(keyOf(track('13', 'Loop 2.wav'))).toBe('bateria')
    expect(keyOf(track('14', 'Kick.wav'))).toBe('bateria')
    expect(keyOf(track('15', 'Violao 1.wav'))).toBe('violoes')
    expect(keyOf(track('16', 'EG 1.wav'))).toBe('guitarras')
  })

  it('o papel manual vale: Click ou Guia marcado na mão fica sozinho', () => {
    expect(keyOf(track('1', 'Bass.wav', { role: 'click' }))).toBeNull()
    expect(keyOf(track('2', 'Vocal.wav', { role: 'guide' }))).toBeNull()
    // Normal na mão num nome de instrumento segue o instrumento.
    expect(keyOf(track('3', 'Keys.wav', { role: 'normal' }))).toBe('teclados')
  })

  it('o nome do usuário vale quando é reconhecido; senão, o do arquivo', () => {
    expect(keyOf(track('1', 'Track 05.wav', { customName: 'Violão' }))).toBe('violoes')
    expect(keyOf(track('2', 'Keys.wav', { customName: 'Pad do Rafa' }))).toBe('teclados')
    expect(keyOf(track('3', 'Keys.wav', { customName: 'Rafa' }))).toBe('teclados')
    expect(keyOf(track('4', 'Track 05.wav', { customName: 'Rafa' }))).toBe('outros')
  })

  it('nome desconhecido vai pra Outros', () => {
    expect(keyOf(track('1', 'Track 05.wav'))).toBe('outros')
    expect(keyOf(track('2', 'Audio 7.wav'))).toBe('outros')
    expect(keyOf(track('3', ''))).toBe('outros')
  })
})

describe('planGroups', () => {
  // A Boa Parte, 17 faixas (lista do roteiro da T1).
  const A_BOA_PARTE: ChannelIdentity[] = [
    track('click', 'Click.wav'), track('guia', 'Guia.wav'), track('bat', 'Bateria.wav'), track('perc', 'Percussao.wav'),
    track('bx', 'Baixo.wav'), track('sb', 'Synth Bass.wav'),
    track('v1', 'Violao 1.wav'), track('v2', 'Violao 2.wav'), track('v3', 'Violao 3.wav'),
    track('g1', 'Guitarra 1.wav'), track('g2', 'Guitarra 2.wav'), track('g3', 'Guitarra 3.wav'), track('g4', 'Guitarra 4.wav'),
    track('t1', 'Teclado 1.wav'), track('t2', 'Teclado 2.wav'), track('t3', 'Teclado 3.wav'), track('pno', 'Piano.wav'),
  ]

  it('A Boa Parte: Click e Guia sozinhos e 5 grupos, 7 canais', () => {
    const plan = planGroups(A_BOA_PARTE.map(member))
    expect(plan.alone).toEqual(['click', 'guia'])
    expect(plan.groupOf).toEqual({
      bat: 'bateria', perc: 'bateria', bx: 'baixo', sb: 'baixo',
      v1: 'violoes', v2: 'violoes', v3: 'violoes',
      g1: 'guitarras', g2: 'guitarras', g3: 'guitarras', g4: 'guitarras',
      t1: 'teclados', t2: 'teclados', t3: 'teclados', pno: 'teclados',
    })
    expect(plan.alone.length + new Set(Object.values(plan.groupOf)).size).toBe(7)
  })

  it('família com uma faixa só fica sozinha, na ordem da entrada', () => {
    const plan = planGroups([
      track('d1', 'Drums.wav'), track('bx', 'Bass.wav'), track('click', 'Click.wav'), track('d2', 'Drums 2.wav'), track('ag', 'AG.wav'),
    ].map(member))
    expect(plan.groupOf).toEqual({ d1: 'bateria', d2: 'bateria' })
    expect(plan.alone).toEqual(['bx', 'click', 'ag'])
  })

  it('dois Clicks e duas Guias ficam cada um sozinho', () => {
    const plan = planGroups([
      track('c1', 'Click.wav'), track('c2', 'Click - No Drums.wav'), track('gu1', 'Guia.wav'), track('gu2', 'Guide 2.wav'),
    ].map(member))
    expect(plan.groupOf).toEqual({})
    expect(plan.alone).toEqual(['c1', 'c2', 'gu1', 'gu2'])
  })

  it('o papel manual e o nome do usuário decidem quem junta', () => {
    const plan = planGroups([
      track('a', 'Track 1.wav', { customName: 'Teclado' }),
      track('b', 'Keys.wav'),
      track('c', 'Keys 2.wav', { role: 'click' }),
      track('d', 'Vox.wav', { role: 'guide' }),
      track('e', 'Vocal 2.wav'),
    ].map(member))
    expect(plan.groupOf).toEqual({ a: 'teclados', b: 'teclados' })
    expect(plan.alone).toEqual(['c', 'd', 'e'])
  })

  it('duas faixas sem família conhecida juntam em Outros; uma só fica sozinha', () => {
    expect(planGroups([track('x', 'Track 05.wav'), track('y', 'Audio 7.wav')].map(member)).groupOf).toEqual({ x: 'outros', y: 'outros' })
    expect(planGroups([track('x', 'Track 05.wav'), track('bx', 'Bass.wav')].map(member))).toEqual({ groupOf: {}, alone: ['x', 'bx'] })
  })

  it('lista vazia não dá grupo nenhum', () => {
    expect(planGroups([])).toEqual({ groupOf: {}, alone: [] })
  })
})

// O id do canal do grupo (T2): a gravação reconhece o grupo pelo id e nunca grava ele no registro nem
// no .zip. Forma `<id da música>:grupo:<chave>`, uma por chave do GROUPS.
describe('id do grupo', () => {
  it('é <id da música>:grupo:<chave>, um por chave, e todos são reconhecidos', () => {
    expect(groupChannelId('s1', 'bateria')).toBe('s1:grupo:bateria')
    const songId = '6f1c2e9a-0b7d-4c3e-9f20-1a2b3c4d5e6f'
    const ids = (Object.keys(GROUPS) as GroupKey[]).map((key) => groupChannelId(songId, key))
    expect(ids).toEqual(['bateria', 'baixo', 'violoes', 'guitarras', 'teclados', 'vozes', 'outros'].map((k) => `${songId}:grupo:${k}`))
    expect(new Set(ids).size).toBe(7)
    expect(ids.every(isGroupChannelId)).toBe(true)
  })

  it('o id de faixa de verdade (uuid, faixa da separação, id antigo) nunca é de grupo', () => {
    for (const id of ['a', 'vb', '6f1c2e9a-0b7d-4c3e-9f20-1a2b3c4d5e6f', 'sep_1:0', 'grupo', 'bateria', 's1:grupobateria', '']) {
      expect(isGroupChannelId(id)).toBe(false)
    }
  })

  it('qualquer id com a marca :grupo: conta como grupo (na dúvida, não grava)', () => {
    expect(isGroupChannelId('s1:grupo:qualquer')).toBe(true)
    expect(isGroupChannelId(':grupo:')).toBe(true)
    // Do registro pode vir qualquer coisa: o que não é texto não é grupo.
    for (const v of [undefined, null, 42, {}]) expect(isGroupChannelId(v as unknown as string)).toBe(false)
  })
})
