// ATUALIZAR NO MULTITRACKS: o click e a voz guia novos que ainda vão entrar na música do palco. Cada
// troca fica guardada no aparelho antes de acontecer. Com o motor do palco desligado (a Separação
// aberta pela tela inicial) ela espera o Multitracks abrir, sem decodificar o repertório inteiro só
// por causa de um canal; com a VS tocando, espera a parada; e se o app fechar no meio, entra na próxima.
import { get, update } from 'idb-keyval'

export interface StageSwap { id: string; sepId: string; click?: File; guide?: File }

const keyOf = (userId: string | null) => `mt_sep_swaps_${userId ?? 'anonimo'}`
const asList = (v: unknown): StageSwap[] => (Array.isArray(v) ? v.filter((s): s is StageSwap => typeof (s as StageSwap | null)?.sepId === 'string') : [])

/** Guarda a troca. Fica uma por separação, com o arquivo mais novo de cada canal. */
export async function addSwap(userId: string | null, swap: StageSwap): Promise<void> {
  await update<unknown>(keyOf(userId), (v) => {
    const list = asList(v)
    return [...list.filter((s) => s.sepId !== swap.sepId), { ...list.find((s) => s.sepId === swap.sepId), ...swap }]
  })
}

/** A próxima troca a fazer; nula sem nenhuma. */
export async function nextSwap(userId: string | null): Promise<StageSwap | null> {
  return asList(await get<unknown>(keyOf(userId)))[0] ?? null
}

/** A troca terminou. A que chegou no lugar dela enquanto isso tem outra id e fica. */
export async function doneSwap(userId: string | null, id: string): Promise<void> {
  await update<unknown>(keyOf(userId), (v) => asList(v).filter((s) => s.id !== id))
}
