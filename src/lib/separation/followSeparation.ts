// Acompanhar a separação no servidor até ela terminar. Ela já foi contada no mês e continua lá mesmo com a
// internet daqui fora do ar: a pergunta que não volta é feita de novo, e só cinco minutos seguidos sem
// resposta fazem a tela desistir. Antes, uma queda de um segundo perdia a música e a cota.

/** De quanto em quanto tempo a tela pergunta. */
const ASK_EVERY_MS = 4000
/** Perguntas seguidas sem resposta antes de desistir: cinco minutos. */
const MAX_MISSES = 75
/** A partir de quantas seguidas a tela avisa (uma só passa sem ninguém notar). */
const TELL_AT = 2
/** Perguntas com o motor ainda trabalhando antes de desistir: trinta minutos (separar leva poucos minutos). */
const MAX_ASKS = 450
/** O motor parou sem entregar (o Replicate também cancela e aborta). */
const DEAD = new Set(['failed', 'canceled', 'aborted'])
/** Recusas que passam sozinhas: login renovando, tempo esgotado, perguntas demais. */
const PASSING = new Set([401, 408, 425, 429])

type Output = Record<string, unknown>
interface Answer { prediction?: { status?: string; output?: Output | null }; error?: string }

/** O estado que veio na resposta; nula quando não dá pra saber (rede, servidor, página de erro no lugar dela). */
async function read(ask: () => Promise<Response>): Promise<{ status: string; output: Output | null } | null> {
  let res: Response
  let body: Answer
  try {
    res = await ask()
    body = (await res.json()) as Answer
  } catch {
    return null
  }
  if (!res.ok && res.status < 500 && !PASSING.has(res.status)) throw new Error(body.error)
  const p = res.ok ? body.prediction : undefined
  return p?.status ? { status: p.status, output: p.output ?? null } : null
}

/** As faixas, quando ela termina (nulo se terminou sem nenhuma). Erro: o motor não conseguiu, ou perdeu o contato. */
export async function followSeparation(first: string, i: {
  /** A consulta ao servidor. */
  ask(): Promise<Response>
  /** Antes de cada pergunta; verdadeiro quando as últimas não voltaram. */
  onAsk(lost: boolean): void
  errors: { engine: string; lost: string; slow: string }
}): Promise<Output | null> {
  let status = first
  let output: Output | null = null
  let misses = 0
  let asks = 0
  while (status !== 'succeeded') {
    if (DEAD.has(status)) throw new Error(i.errors.engine)
    // O motor que fica "em andamento" pra sempre (fila parada) não prende a tela.
    if (++asks > MAX_ASKS) throw new Error(i.errors.slow)
    i.onAsk(misses >= TELL_AT)
    await new Promise((ok) => setTimeout(ok, ASK_EVERY_MS))
    const now = await read(i.ask)
    if (now) {
      misses = 0
      status = now.status
      output = now.output
    } else if (++misses >= MAX_MISSES) throw new Error(i.errors.lost)
  }
  return output
}
