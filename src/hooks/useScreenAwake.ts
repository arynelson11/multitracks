// A tela acesa enquanto a Biblioteca baixa, grava e prepara a música (v1.4.27, item 4). No celular e
// no iPad, a tela apagando (ou o Safari indo pro fundo) parava o baixar no meio, e nada no app tratava
// isso. Pede a trava de tela do navegador (`navigator.wakeLock.request('screen')`) e solta quando o
// trabalho acaba (no fim, na falha e no Cancelar). O navegador solta a trava quando a aba some;
// quando ela volta a ficar visível no meio do trabalho, pede de novo. Solta pelo sistema com a aba à
// vista, conta como sem trava até o próximo pedido (v1.4.27-fix, item 6).
import { useEffect, useState } from 'react'

interface WakeLockSentinelLike {
  released?: boolean
  release(): Promise<void>
  addEventListener?(type: 'release', listener: () => void): void
}
interface WakeLockLike {
  request(type: 'screen'): Promise<WakeLockSentinelLike>
}

function wakeLockApi(): WakeLockLike | null {
  if (typeof navigator === 'undefined') return null
  const api = (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock
  return api && typeof api.request === 'function' ? api : null
}

/**
 * `off`: nada a segurar. `asking`: pedindo. `held`: a tela está presa acesa. `missing`: o aparelho não
 * tem a trava, ou o pedido falhou (economia de bateria, permissão): quem usa avisa a pessoa pra deixar
 * a tela acesa (no celular e no iPad).
 */
export type ScreenAwake = 'off' | 'asking' | 'held' | 'missing'

export function useScreenAwake(active: boolean): ScreenAwake {
  const supported = wakeLockApi() !== null
  // O resultado do último pedido, zerado a cada vez que o trabalho começa ou acaba.
  const [result, setResult] = useState<'held' | 'failed' | null>(null)
  const [episode, setEpisode] = useState(active)
  if (episode !== active) {
    setEpisode(active)
    setResult(null)
  }

  useEffect(() => {
    const api = wakeLockApi()
    if (!active || !api) return
    let disposed = false
    let sentinel: WakeLockSentinelLike | null = null
    let asking = false
    const ask = () => {
      // A trava marcada como solta (released) conta como sem trava, mesmo sem o aviso (revisão do baixar, M2).
      if (sentinel?.released) sentinel = null
      if (disposed || asking || sentinel || document.visibilityState === 'hidden') return
      asking = true
      api.request('screen').then((s) => {
        asking = false
        if (disposed) {
          void s.release().catch(() => { /* já solta */ })
          return
        }
        sentinel = s
        s.addEventListener?.('release', () => {
          if (sentinel !== s) return
          sentinel = null
          // Solta pelo sistema com a aba à vista (economia de bateria): vira sem trava, e a frase aparece
          // até o próximo pedido dar certo (no próximo visibilitychange). Com a aba sumindo, é o de sempre.
          if (!disposed && document.visibilityState === 'visible') setResult('failed')
        })
        setResult('held')
      }, (e: unknown) => {
        asking = false
        if (disposed) return
        console.warn('[Biblioteca] a tela não ficou presa acesa', e)
        setResult('failed')
      })
    }
    const onVisibility = () => { if (document.visibilityState === 'visible') ask() }
    document.addEventListener('visibilitychange', onVisibility)
    ask()
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      const s = sentinel
      sentinel = null
      if (s && !s.released) void s.release().catch(() => { /* já solta */ })
    }
  }, [active])

  if (!active) return 'off'
  if (!supported || result === 'failed') return 'missing'
  return result === 'held' ? 'held' : 'asking'
}
