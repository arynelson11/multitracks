// Acompanhar a separação até o fim: ela já foi contada no mês e continua no servidor, então uma consulta
// que não volta (rede, servidor fora do ar, página de erro) nunca pode perder ela.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { followSeparation } from './followSeparation'

const ERRORS = { engine: 'não deu certo', lost: 'perdemos o contato', slow: 'demorando demais' }
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new SyntaxError('html'); return body } }) as unknown as Response
const working = () => reply(200, { prediction: { status: 'processing' } })
const ready = () => reply(200, { prediction: { status: 'succeeded', output: { vocals: 'https://ia/v.wav' } } })

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

/** Responde na ordem (a última se repete); devolve o que saiu e quantas vezes perguntou. */
function follow(answers: (() => Response | Promise<Response>)[], first = 'starting') {
  const asked: boolean[] = []
  let n = 0
  const out: { value?: unknown; error?: string } = {}
  void followSeparation(first, { ask: async () => answers[Math.min(n++, answers.length - 1)](), onAsk: (lost) => { asked.push(lost) }, errors: ERRORS })
    .then((value) => { out.value = value }, (e: Error) => { out.error = e.message })
  return { out, asked, count: () => n, run: (ms: number) => vi.advanceTimersByTimeAsync(ms) }
}

describe('followSeparation', () => {
  it('pergunta de 4 em 4 segundos até terminar, e devolve as faixas', async () => {
    const f = follow([working, working, ready])
    await f.run(3999)
    expect(f.count()).toBe(0)
    await f.run(1)
    expect(f.count()).toBe(1)
    await f.run(8000)
    expect(f.out.value).toEqual({ vocals: 'https://ia/v.wav' })
    expect(f.asked).toEqual([false, false, false])
    await f.run(20_000)
    expect(f.count()).toBe(3)
  })

  it.each([
    ['a internet caiu', () => { throw new TypeError('Failed to fetch') }],
    ['o servidor não aguentou', () => reply(504, undefined)],
    ['o motor não respondeu ao servidor', () => reply(502, { error: 'Separation service unavailable' })],
    ['perguntas demais', () => reply(429, { error: 'Too many requests' })],
    ['o login ainda não renovou', () => reply(401, { error: 'Invalid or expired token' })],
    ['a rede do lugar respondeu no lugar do servidor', () => reply(200, undefined)],
    ['uma resposta sem a separação', () => reply(200, {})],
  ])('%s: continua perguntando, avisa na segunda seguida, e a separação não se perde', async (_, miss) => {
    const f = follow([working, miss, miss, miss, working, ready])
    await f.run(4000 * 6)
    expect(f.out).toEqual({ value: { vocals: 'https://ia/v.wav' } })
    expect(f.asked).toEqual([false, false, false, true, true, false])
  })

  it('cinco minutos seguidos sem resposta: desiste com a frase; uma resposta no meio recomeça a conta', async () => {
    const down = () => { throw new TypeError('Failed to fetch') }
    const f = follow([...Array.from({ length: 70 }, () => down), working, down])
    await f.run(4000 * (71 + 74))
    expect(f.out).toEqual({})
    await f.run(4000)
    expect(f.out).toEqual({ error: 'perdemos o contato' })
    const total = f.count()
    await f.run(60_000)
    expect(f.count()).toBe(total)
  })

  it('o servidor recusou de vez (não é desta conta): para na hora, com o motivo dele', async () => {
    const f = follow([() => reply(403, { error: 'Forbidden: not the owner of this prediction' })])
    await f.run(4000)
    expect(f.out).toEqual({ error: 'Forbidden: not the owner of this prediction' })
  })

  it('o motor falhou ou foi cancelado: para e diz que não deu certo', async () => {
    for (const status of ['failed', 'canceled', 'aborted']) {
      const f = follow([() => reply(200, { prediction: { status } })])
      await f.run(4000)
      expect(f.out).toEqual({ error: 'não deu certo' })
    }
  })

  it('terminou sem as faixas: devolve nulo, e quem chama mostra a frase', async () => {
    const f = follow([() => reply(200, { prediction: { status: 'succeeded' } })])
    await f.run(4000)
    expect(f.out).toEqual({ value: null })
  })

  it('o motor em andamento por trinta minutos: desiste com a frase, sem prender a tela', async () => {
    const f = follow([working])
    await f.run(4000 * 449)
    expect(f.out).toEqual({})
    await f.run(4000)
    expect(f.out).toEqual({ error: 'demorando demais' })
    expect(f.count()).toBe(450)
  })
})
