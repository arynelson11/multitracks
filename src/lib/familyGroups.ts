// A tabela das famílias que juntam no perfil de pouca memória (T1 do plano de 2026-11-29). Puro:
// sem React nem Web Audio. A montagem por família (src/audio/songAssembly.ts, T3) usa.
//
// Os grupos são as classes de cor do mixer (FAMILY_COLOR em channelNames.ts, paleta aprovada pelo
// dono em 2026-11-16): o teste confere que a tabela bate com elas. Click e Guia nunca juntam, cada
// um fica sozinho mesmo com dois (a leitura do compasso lê cada click; a saída deles é própria). A
// família de cada faixa vem do channelFamily (papel manual e nome do usuário valem), nunca só do
// nome do arquivo. Família com uma faixa só não vira grupo: fica a faixa original, editável.
import type { ChannelRole } from '../types'
import { channelFamily, resolveChannelRole, type ChannelFamily, type ChannelIdentity } from './channelNames'

export type GroupKey = 'bateria' | 'baixo' | 'violoes' | 'guitarras' | 'teclados' | 'vozes' | 'outros'

export interface FamilyGroup {
  // Nome do grupo na tela. Também é reconhecido pelo channelNames como uma família do grupo.
  label: string
  families: readonly ChannelFamily[]
}

// Na ordem do mixer (FAMILY_RANK). Percussão entra na Bateria (mesma cor e mesma função de pulso);
// Strings, Orquestra e FX já são Teclado no channelNames, e Soprano, Contralto e Tenor, Backing.
export const GROUPS: Readonly<Record<GroupKey, FamilyGroup>> = Object.freeze({
  bateria: { label: 'Bateria', families: ['bateria', 'percussao'] },
  baixo: { label: 'Baixo', families: ['baixo', 'synthBass'] },
  violoes: { label: 'Violões', families: ['violao'] },
  guitarras: { label: 'Guitarras', families: ['guitarra'] },
  teclados: { label: 'Teclados', families: ['teclado', 'piano', 'pad', 'ambiencia'] },
  vozes: { label: 'Vozes', families: ['vocal', 'backing'] },
  outros: { label: 'Outros', families: ['desconhecido'] },
})

const KEY_OF_FAMILY: ReadonlyMap<ChannelFamily, GroupKey> = new Map(
  (Object.entries(GROUPS) as [GroupKey, FamilyGroup][]).flatMap(([key, group]) => group.families.map((family) => [family, key] as const)),
)

// O que a montagem sabe de cada faixa: a família pelo channelFamily e o papel pelo resolveChannelRole.
export interface GroupMember {
  id: string
  family: ChannelFamily
  role: ChannelRole
}

/**
 * A faixa como a montagem e a conta do peso enxergam: a família pelo channelFamily e o papel pelo
 * resolveChannelRole (papel manual e nome do usuário valem), sem precisar do áudio. A mesma conta
 * pra montagem (songAssembly.ts) e pro teto (memoryBudget.ts).
 */
export function groupMemberOf(ch: ChannelIdentity): GroupMember {
  return { id: ch.id, family: channelFamily(ch), role: resolveChannelRole(ch) }
}

export interface GroupPlan {
  // Id da faixa que entra num grupo, pra chave do grupo.
  groupOf: Record<string, GroupKey>
  // Ids das faixas que ficam como estão (Click, Guia, família de uma faixa só), na ordem da entrada.
  alone: string[]
}

/**
 * O grupo da faixa pela família e pelo papel. Click e Guia ficam fora (null), pelo papel ou pela
 * família: o papel Click ou Guia vence a família do nome, e a família click ou guia nunca junta.
 */
export function groupKeyFor(family: ChannelFamily, role: ChannelRole): GroupKey | null {
  if (role === 'click' || role === 'guide') return null
  return KEY_OF_FAMILY.get(family) ?? null
}

/**
 * Quem junta com quem. Só vira grupo a chave com pelo menos duas faixas; o resto fica sozinho.
 */
export function planGroups(channels: readonly GroupMember[]): GroupPlan {
  const keys = channels.map((ch) => groupKeyFor(ch.family, ch.role))
  const count = new Map<GroupKey, number>()
  for (const key of keys) {
    if (key !== null) count.set(key, (count.get(key) ?? 0) + 1)
  }
  const groupOf: Record<string, GroupKey> = {}
  const alone: string[] = []
  channels.forEach((ch, i) => {
    const key = keys[i]
    if (key !== null && (count.get(key) ?? 0) >= 2) groupOf[ch.id] = key
    else alone.push(ch.id)
  })
  return { groupOf, alone }
}

// O canal do grupo tem um id próprio, `<id da música>:grupo:<chave>`, que nunca é de faixa de
// verdade (as faixas têm uuid). A gravação (repertoireSchema.ts) reconhece o grupo por ele: o
// registro e o .zip só levam as faixas originais, nunca o grupo.
const GROUP_ID_MARK = ':grupo:'

/** O id do canal do grupo da chave nesta música. */
export function groupChannelId(songId: string, key: GroupKey): string {
  return `${songId}${GROUP_ID_MARK}${key}`
}

/** É canal de grupo: qualquer id com a marca `:grupo:` (na dúvida, não grava). O que não é texto não é. */
export function isGroupChannelId(id: string): boolean {
  return typeof id === 'string' && id.includes(GROUP_ID_MARK)
}
