// @vitest-environment jsdom
// A tela acesa enquanto a Biblioteca baixa, grava e prepara (v1.4.27, item 4): com a trava de tela
// simulada (navigator.wakeLock) e sem ela.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useScreenAwake } from './useScreenAwake'

type Sentinel = { released: boolean; release: ReturnType<typeof vi.fn>; addEventListener(type: string, cb: () => void): void; fire(): void }

/** A trava de tela falsa: cada pedido devolve uma trava nova, que o "navegador" pode soltar. */
function fakeWakeLock(fail = false) {
  const sentinels: Sentinel[] = []
  const request = vi.fn(async (type: string) => {
    if (fail) throw new DOMException('sem permissão (teste)', 'NotAllowedError')
    expect(type).toBe('screen')
    let onRelease: (() => void) | null = null
    const s: Sentinel = {
      released: false,
      release: vi.fn(async () => { s.released = true; onRelease?.() }),
      addEventListener: (t, cb) => { if (t === 'release') onRelease = cb },
      fire: () => { s.released = true; onRelease?.() },
    }
    sentinels.push(s)
    return s
  })
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } })
  return { request, sentinels }
}

let visibility: DocumentVisibilityState = 'visible'
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(navigator, 'wakeLock')
  visibility = 'visible'
})

describe('useScreenAwake (item 4)', () => {
  it('com a trava: pede a tela acesa enquanto está ativo e solta no fim', async () => {
    const lock = fakeWakeLock()
    const hook = renderHook(({ on }) => useScreenAwake(on), { initialProps: { on: false } })
    expect(hook.result.current).toBe('off')
    expect(lock.request).not.toHaveBeenCalled()
    await act(async () => { hook.rerender({ on: true }) })
    expect(lock.request).toHaveBeenCalledTimes(1)
    expect(hook.result.current).toBe('held')
    await act(async () => { hook.rerender({ on: false }) })
    expect(lock.sentinels[0].release).toHaveBeenCalledTimes(1)
    expect(hook.result.current).toBe('off')
  })

  it('a aba que volta a ficar visível no meio pede de novo (o navegador solta a trava quando ela some)', async () => {
    const lock = fakeWakeLock()
    const hook = renderHook(() => useScreenAwake(true))
    await act(async () => {})
    expect(lock.request).toHaveBeenCalledTimes(1)
    await act(async () => {
      lock.sentinels[0].fire()
      setVisibility('hidden')
    })
    expect(lock.request).toHaveBeenCalledTimes(1)
    await act(async () => { setVisibility('visible') })
    expect(lock.request).toHaveBeenCalledTimes(2)
    expect(hook.result.current).toBe('held')
    // Visível de novo com a trava ainda presa: não pede outra.
    await act(async () => { setVisibility('visible') })
    expect(lock.request).toHaveBeenCalledTimes(2)
    hook.unmount()
    expect(lock.sentinels[1].release).toHaveBeenCalledTimes(1)
  })

  // v1.4.27-fix, item 6 (revisão do baixar, M2): a trava solta pelo sistema com a aba à vista (economia
  // de bateria) continuava contando como presa, e a frase não aparecia.
  it('a trava solta pelo sistema com a aba à vista vira sem trava; o próximo visibilitychange pede de novo', async () => {
    const lock = fakeWakeLock()
    const hook = renderHook(() => useScreenAwake(true))
    await act(async () => {})
    expect(hook.result.current).toBe('held')
    await act(async () => { lock.sentinels[0].fire() })
    expect(hook.result.current).toBe('missing')
    await act(async () => { setVisibility('visible') })
    expect(lock.request).toHaveBeenCalledTimes(2)
    expect(hook.result.current).toBe('held')
  })

  it('a trava marcada como solta (released), mesmo sem o aviso, conta como sem trava e é pedida de novo', async () => {
    const lock = fakeWakeLock()
    renderHook(() => useScreenAwake(true))
    await act(async () => {})
    lock.sentinels[0].released = true
    await act(async () => { setVisibility('visible') })
    expect(lock.request).toHaveBeenCalledTimes(2)
  })

  it('depois do fim, a aba voltando a ficar visível não pede nada', async () => {
    const lock = fakeWakeLock()
    const hook = renderHook(({ on }) => useScreenAwake(on), { initialProps: { on: true } })
    await act(async () => {})
    await act(async () => { hook.rerender({ on: false }) })
    await act(async () => { setVisibility('hidden'); setVisibility('visible') })
    expect(lock.request).toHaveBeenCalledTimes(1)
  })

  it('o pedido que falha vira "missing" (a frase de deixar a tela acesa aparece)', async () => {
    fakeWakeLock(true)
    const hook = renderHook(() => useScreenAwake(true))
    await act(async () => {})
    expect(hook.result.current).toBe('missing')
  })

  it('sem a trava no aparelho: "missing" enquanto está ativo, "off" parado', () => {
    const hook = renderHook(({ on }) => useScreenAwake(on), { initialProps: { on: true } })
    expect(hook.result.current).toBe('missing')
    hook.rerender({ on: false })
    expect(hook.result.current).toBe('off')
  })
})
