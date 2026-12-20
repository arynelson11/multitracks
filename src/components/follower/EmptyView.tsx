import type React from 'react'

/** Visão sem conteúdo: o que falta e o que fazer, nunca uma tela vazia muda. */
export function EmptyView({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center-safe gap-2 overflow-y-auto px-8 py-6 text-center">
      <span aria-hidden="true" className="mb-2 text-ps-dim">{icon}</span>
      <p className="max-w-[22ch] text-[22px] leading-tight font-bold text-balance text-ps-bone">{title}</p>
      <p className="max-w-[36ch] text-ps-md leading-snug text-balance text-ps-mut">{children}</p>
    </div>
  )
}

/** O nome de uma aba dentro de uma frase. */
export function TabName({ children }: { children: React.ReactNode }) {
  return <b className="font-bold text-ps-bone">{children}</b>
}
