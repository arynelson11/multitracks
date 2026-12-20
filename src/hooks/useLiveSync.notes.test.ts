// @vitest-environment jsdom
// As Anotações e o tom de cada música do repertório no HOST_STATE (celular da banda, 2026-12-20): campos
// opcionais, pra todo celular conectado, com host e celular de versões diferentes convivendo.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { WsMessage } from '../types'
import { cutLiveNotes, LIVE_NOTES_MAX } from '../lib/liveNotes'
import { buildPayload, INITIAL_STATE, readHostState, useLiveSync, type FollowerState } from './useLiveSync'

type HostStatePayload = Extract<WsMessage, { type: 'HOST_STATE' }>['payload']

// Nuvem falsa: guarda quem escuta o canal e o que o líder manda.
const cloud = vi.hoisted(() => {
  const listeners: ((msg: { payload: unknown }) => void)[] = []
  const sent: { event: string; payload: unknown }[] = []
  const channel = {
    on(_type: string, _filter: unknown, cb: (msg: { payload: unknown }) => void) { listeners.push(cb) },
    subscribe() {},
    send(msg: { event: string; payload: unknown }) { sent.push(msg) },
  }
  return { listeners, sent, supabase: { channel: () => channel, removeChannel: () => {} } }
})
vi.mock('../lib/supabase', () => ({ supabase: cloud.supabase }))

// WebSocket falso da rede local: o teste entrega as mensagens do líder na mão.
class FakeWebSocket {
  static OPEN = 1
  static instances: FakeWebSocket[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onclose: (() => void) | null = null
  onerror: ((err: unknown) => void) | null = null
  constructor() { FakeWebSocket.instances.push(this) }
  send() {}
  close() {}
}

const NOTAS = '1. Abertura (Tom: C)\n2. Ceia depois da 3ª música'

const leader = (): FollowerState => ({
  ...INITIAL_STATE, songName: 'Teste', setlist: ['Teste', 'Outra', 'Sem tom'], setlistKeys: ['F#', 'Am', null], notes: NOTAS,
})

// O que um host da versão anterior manda: sem notes e sem setlistKeys.
function oldHostPayload(): HostStatePayload {
  const payload: Partial<HostStatePayload> = { ...buildPayload(leader()) }
  delete payload.notes
  delete payload.setlistKeys
  return payload as HostStatePayload
}

/** Um payload com campos que não são o que deveriam ser (rede, versão futura, dado estragado). */
const strange = (over: Record<string, unknown>) => ({ ...buildPayload(leader()), ...over }) as unknown as HostStatePayload

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  FakeWebSocket.instances = []
  cloud.listeners.length = 0
  cloud.sent.length = 0
  delete window.playbackDesktop
  window.history.replaceState(null, '', '/')
})

describe('Anotações e tons do repertório no HOST_STATE', () => {
  it('INITIAL_STATE começa sem anotação e sem tons', () => {
    expect(INITIAL_STATE.notes).toBe('')
    expect(INITIAL_STATE.setlistKeys).toEqual([])
  })

  it('buildPayload leva as anotações e os tons, sem montar lista nova a cada envio', () => {
    const state = leader()
    const payload = buildPayload(state)
    expect(payload.notes).toBe(NOTAS)
    expect(payload.setlistKeys).toEqual(['F#', 'Am', null])
    // O payload sai várias vezes por segundo: a lista é a mesma do estado.
    expect(payload.setlistKeys).toBe(state.setlistKeys)
  })

  it('o setlist continua a lista de nomes de antes (o celular da versão anterior lê ele)', () => {
    expect(buildPayload(leader()).setlist).toEqual(['Teste', 'Outra', 'Sem tom'])
  })

  it('as anotações saem com no máximo 4.000 caracteres', () => {
    expect(LIVE_NOTES_MAX).toBe(4000)
    const payload = buildPayload({ ...leader(), notes: 'a'.repeat(9000) })
    expect(payload.notes).toHaveLength(4000)
    // No limite exato nada é cortado, e o texto curto volta o mesmo.
    expect(cutLiveNotes('b'.repeat(4000))).toHaveLength(4000)
    expect(cutLiveNotes(NOTAS)).toBe(NOTAS)
  })

  it('o corte não parte um emoji ao meio', () => {
    const cut = cutLiveNotes(`${'a'.repeat(3999)}🎸 fim`)
    expect(cut).toBe('a'.repeat(3999))
  })

  it('host antigo sem os campos: anotação vazia e nenhum tom, com o resto igual', () => {
    const lido = readHostState(oldHostPayload(), false)
    expect(lido.notes).toBe('')
    expect(lido.setlistKeys).toEqual([])
    expect(lido.setlist).toEqual(['Teste', 'Outra', 'Sem tom'])
    expect(lido.songName).toBe('Teste')
  })

  it('campo malformado vira vazio em vez de lixo na tela', () => {
    for (const notes of [42, null, {}, ['a'], true]) expect(readHostState(strange({ notes }), false).notes).toBe('')
    for (const setlistKeys of ['G', 7, null, {}]) expect(readHostState(strange({ setlistKeys }), false).setlistKeys).toEqual([])
    // Item a item: o que não é um tom vira nulo, sem mudar a posição dos outros.
    expect(readHostState(strange({ setlistKeys: [1, 'G', null, 'qualquer', 'Bbm'] }), false).setlistKeys).toEqual([null, 'G', null, null, 'Bbm'])
  })

  it('anotação maior que o teto também é cortada na leitura', () => {
    expect(readHostState(strange({ notes: 'a'.repeat(50_000) }), false).notes).toHaveLength(4000)
  })

  it('listas que não vieram viram listas vazias (a tela desenha o repertório pra todos)', () => {
    const lido = readHostState(strange({ setlist: undefined, sections: undefined, channels: 'x' }), false)
    expect(lido.setlist).toEqual([])
    expect(lido.sections).toEqual([])
    expect(lido.channels).toEqual([])
    // Nome que não é texto não muda a posição das outras músicas (o índice é o que o comando manda).
    expect(readHostState(strange({ setlist: ['A', 3, 'C'] }), false).setlist).toEqual(['A', '', 'C'])
  })

  it('pela rede local, o celular que só segue recebe as anotações e os tons', () => {
    vi.stubGlobal('WebSocket', FakeWebSocket)
    const { result } = renderHook(() => useLiveSync(INITIAL_STATE))
    const ws = FakeWebSocket.instances[0]
    act(() => ws.onmessage?.({ data: JSON.stringify({ type: 'HOST_STATE', payload: buildPayload(leader()) }) }))
    expect(result.current.followerState.controlEnabled).toBe(false)
    expect(result.current.followerState.notes).toBe(NOTAS)
    expect(result.current.followerState.setlistKeys).toEqual(['F#', 'Am', null])
  })

  it('pela nuvem, o celular recebe as anotações e os tons', () => {
    window.history.replaceState(null, '', '/?s=ABC123')
    const { result } = renderHook(() => useLiveSync(INITIAL_STATE))
    act(() => cloud.listeners.forEach((cb) => cb({ payload: buildPayload(leader()) })))
    expect(result.current.followerState.controlEnabled).toBe(false)
    expect(result.current.followerState.notes).toBe(NOTAS)
    expect(result.current.followerState.setlistKeys).toEqual(['F#', 'Am', null])
  })

  it('o líder manda os dois campos nos dois caminhos', () => {
    vi.useFakeTimers()
    const broadcastState = vi.fn()
    window.playbackDesktop = { isElectron: true, broadcastState } as unknown as NonNullable<Window['playbackDesktop']>
    renderHook(() => useLiveSync(leader(), 'ABC123'))
    act(() => { vi.advanceTimersByTime(600) })
    expect(broadcastState.mock.calls.at(-1)?.[0]).toMatchObject({ type: 'HOST_STATE', payload: { notes: NOTAS, setlistKeys: ['F#', 'Am', null] } })
    expect(cloud.sent.at(-1)?.payload).toMatchObject({ notes: NOTAS, setlistKeys: ['F#', 'Am', null] })
  })
})
