// ATUALIZAR NO MULTITRACKS: o click, a voz guia e as seções que ainda vão entrar na música do palco. Cada
// troca fica guardada no aparelho antes de acontecer. Com o motor do palco desligado (a Separação
// aberta pela tela inicial) ela espera o Multitracks abrir, sem decodificar o repertório inteiro só
// por causa de um canal; com a VS tocando, espera a parada; e se o app fechar no meio, entra na próxima.
import { get, update } from 'idb-keyval'
import type { StageUpdate } from '../../components/separation/studio/contracts'

export interface StageSwap extends StageUpdate { id: string; sepId: string }

const keyOf = (userId: string | null) => `mt_sep_swaps_${userId ?? 'anonimo'}`
const asList = (v: unknown): StageSwap[] => (Array.isArray(v) ? v.filter((s): s is StageSwap => typeof (s as StageSwap | null)?.sepId === 'string') : [])

/**
 * Guarda a troca. Fica uma por separação, com o mais novo de cada coisa. As seções que esperavam não
 * chegaram a entrar: o palco ainda tem as de antes delas, e por isso o `from` junta os dois.
 */
export async function addSwap(userId: string | null, swap: StageSwap): Promise<void> {
  await update<unknown>(keyOf(userId), (v) => {
    const list = asList(v)
    const old = list.find((s) => s.sepId === swap.sepId)
    const sections = swap.sections && { to: swap.sections.to, from: [...(old?.sections?.from ?? []), ...swap.sections.from] }
    return [...list.filter((s) => s !== old), { ...old, ...swap, ...(sections ? { sections } : {}) }]
  })
}

/** A próxima troca a fazer, fora as de `skip`; nula sem nenhuma. */
export async function nextSwap(userId: string | null, skip: ReadonlySet<string>): Promise<StageSwap | null> {
  return asList(await get<unknown>(keyOf(userId))).find((s) => !skip.has(s.id)) ?? null
}

/** A troca terminou. A que chegou no lugar dela enquanto isso tem outra id e fica. */
export async function doneSwap(userId: string | null, id: string): Promise<void> {
  await update<unknown>(keyOf(userId), (v) => asList(v).filter((s) => s.id !== id))
}
