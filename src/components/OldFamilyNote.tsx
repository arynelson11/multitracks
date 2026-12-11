/**
 * A linha das faixas juntas por família (perfil de pouca memória, T4 de 2026-11-29) no palco antigo
 * (o do iPhone e do celular), logo embaixo da barra "MIXER • N CANAIS", na largura do mixer: a linha
 * do mixer ou, com o EDITAR CANAIS ligado, a frase do grupo. Componente à parte pra ser medido no
 * verify-layout (o palco antigo inteiro mora no App.tsx). Com a música faixa por faixa, o App não
 * monta nada.
 */
export function OldFamilyNote({ text }: { text: string }) {
  return (
    <div data-family-bar="" className="shrink-0 border-b border-border bg-[#141416] px-3 sm:px-4 py-1.5 short:py-1">
      <p data-family-note="" role="status" className="font-ps-sans text-ps-sm leading-snug text-pretty text-ps-mut">{text}</p>
    </div>
  )
}
