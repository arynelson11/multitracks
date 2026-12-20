import { useMemo } from 'react'
import type React from 'react'

/** Colunas da linha mais comprida (o tab anda até a próxima coluna múltipla de 8, como no pre). */
function columnsOf(text: string): number {
  let max = 1
  for (const line of text.split('\n')) {
    let n = 0
    for (const ch of line) n += ch === '\t' ? 8 - (n % 8) : 1
    if (n > max) max = n
  }
  return max
}

/**
 * CIFRA: o texto colado, no tom que o palco toca, em fonte mono e no maior tamanho em que a linha mais
 * comprida cabe na largura (a letra da JetBrains Mono tem 0,6 do tamanho da fonte), de 15 a 30 px, e com
 * umas 9 linhas à vista com o celular deitado. A que não cabe nem em 15 px rola de lado dentro da área
 * dela, nunca a página.
 */
export function ChordsView({ text, note }: { text: string; note?: string }) {
  const columns = useMemo(() => columnsOf(text), [text])
  return (
    // data-scroll-reach: o que passa da borda chega rolando de lado, dentro da caixa.
    <div data-scroll-reach="" className="h-full overflow-auto overscroll-contain px-3 py-4">
      {note && <p className="mb-3 text-ps-base leading-snug text-ps-mut">{note}</p>}
      <pre
        style={{ '--cols': columns } as React.CSSProperties}
        className="mx-auto w-max min-w-full font-ps-mono text-[clamp(15px,min(calc((100cqw-24px)/(var(--cols)*0.602)),max(19px,7.6cqh)),30px)] leading-[1.5] font-medium whitespace-pre text-ps-bone"
      >
        {text}
      </pre>
    </div>
  )
}
