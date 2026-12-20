import { useCallback, useLayoutEffect, useRef } from 'react'

/** A mesma função pra sempre, chamando a mais nova por dentro: a faixa memorizada não renderiza à toa. */
export function useStable<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  const latest = useRef(fn)
  useLayoutEffect(() => { latest.current = fn })
  return useCallback((...a: A) => latest.current(...a), [])
}
