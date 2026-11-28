// A frase do andamento com o limite de trocas (v1.4.27, item 5): como um useState de texto, mas
// mudando no máximo 4 vezes por segundo, com a última sempre aparecendo.
import { useEffect, useState } from 'react'
import { createPhraseThrottle } from '../lib/phraseThrottle'

export function useThrottledPhrase(initial = ''): [string, (text: string) => void] {
  const [phrase, setPhrase] = useState(initial)
  const [throttle] = useState(() => createPhraseThrottle(setPhrase))
  // A que estava esperando não chega depois de a tela sair.
  useEffect(() => () => throttle.cancel(), [throttle])
  return [phrase, throttle.push]
}
