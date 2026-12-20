// A sessão da tela da Separação no verificador: no lugar do áudio e da nuvem, os dados do estado pedido na
// página (separacao.ts). Troca o src/hooks/useSeparationSession.ts só neste build (vite.config.ts).
import { useState } from 'react'
import { parseSeparacao, sessionFor } from '../separacao'

export function useSeparationSession() {
  const [session] = useState(() => {
    const estado = parseSeparacao(new URLSearchParams(location.search).get('estado'))
    if (!estado) throw new Error('a tela da Separação sem um estado separacao-*')
    return sessionFor(estado)
  })
  return session
}
