// Peças miúdas dos painéis da Separação: a frase de ajuda, a linha com rótulo, as opções que dividem a
// largura, o par de setas com o valor no meio e o botão principal do pé.
import type { ComponentProps, ReactNode } from 'react'
import { Lock } from 'lucide-react'
import { Icon } from '../../../stage/icons'
import { Button, Segmented, cx, type SegmentedProps } from '../../../ui'

export function Note({ children, className, ...rest }: ComponentProps<'p'>) {
  return <p {...rest} className={cx('text-pretty text-ps-mut', className)}>{children}</p>
}

/** Rótulo de um lado, controle do outro. */
export function Row({ children, dimmed = false }: { children: ReactNode; dimmed?: boolean }) {
  return <div className={cx('flex items-center justify-between gap-2.5', dimmed && 'opacity-40')}>{children}</div>
}

/** Rótulo em cima, controle embaixo. */
export function Group({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2">{children}</div>
}

// As opções do kit, dividindo a largura e descendo de linha quando não cabem. O seletor de filho vale
// mais que a classe da própria opção, então não disputa com ela.
const WIDE = 'w-full flex-wrap [&>button]:grow [&>button]:px-2 [&>button]:text-[11.5px] [&>button]:font-bold [&>button]:tracking-[0.04em]'
const FREE_WIDTH = '[&>button]:min-w-[50px]'
const EVEN = '[&>button]:min-w-ps-touch [&>button]:basis-0 [&>button]:px-0.5!'

/** `even`: todas com a mesma largura, numa linha só (os compassos). */
export function Options<T extends string>({ even = false, ...rest }: Omit<SegmentedProps<T>, 'className'> & { even?: boolean }) {
  return <Segmented {...rest} className={cx(WIDE, even ? EVEN : FREE_WIDTH)} />
}

const STEP =
  'inline-flex shrink-0 items-center justify-center rounded-ps-lg bg-ps-s2 text-ps-bone inset-ring inset-ring-ps-line transition-[box-shadow,transform] duration-150 hover:inset-ring-ps-line-2 active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or disabled:pointer-events-none'

export function StepButton({ icon, label, big = false, ...rest }: Omit<ComponentProps<'button'>, 'children' | 'className'> & { icon: 'minus' | 'plus' | 'chl' | 'chr'; label: string; big?: boolean }) {
  return <button {...rest} type="button" aria-label={label} title={label} className={cx(STEP, big ? 'size-12' : 'size-ps-touch')}><Icon name={icon} /></button>
}

/** Seta, valor, seta. */
export function Stepper({ value, back, forward, disabled = false, onStep }: { value: string; back: string; forward: string; disabled?: boolean; onStep(d: 1 | -1): void }) {
  return (
    <div className="flex items-center gap-1.5">
      <StepButton icon="chl" label={back} disabled={disabled} onClick={() => onStep(-1)} />
      <output className="ps-num w-[62px] text-center font-bold">{value}</output>
      <StepButton icon="chr" label={forward} disabled={disabled} onClick={() => onStep(1)} />
    </div>
  )
}

/**
 * O botão largo dos painéis. `locked`: fora do plano, com o cadeado e o motivo na dica, e ainda tocável
 * (quem monta a tela decide o que o toque abre).
 */
export function WideButton({ locked = null, icon, title, ...rest }: Omit<ComponentProps<typeof Button>, 'className' | 'size'> & { locked?: string | null }) {
  return <Button {...rest} title={locked ?? title} icon={locked ? <Lock className="size-[17px]" /> : icon} className="h-12 w-full" />
}

const SMALL =
  'inline-flex min-h-ps-touch min-w-0 items-center justify-center gap-1.5 rounded-ps-md bg-ps-s2 px-[5px] py-1 text-[12px] leading-[1.15] font-bold text-ps-bone inset-ring inset-ring-ps-line transition-[box-shadow,transform] duration-150 hover:inset-ring-ps-line-2 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'

/** Botão pequeno, que divide a linha com outros (as partes da voz guia, Bater o tempo). */
export function SmallButton(p: Omit<ComponentProps<'button'>, 'className' | 'type'>) {
  return <button {...p} type="button" className={SMALL} />
}

/** Botão que é só texto (Mostrar todas, Limpar todas). A folga do alvo de 44 px não empurra o que está em volta. */
export function TextButton({ children, ...rest }: Omit<ComponentProps<'button'>, 'className'>) {
  return (
    <button {...rest} type="button" className="-mx-1 -my-1.5 inline-flex min-h-ps-touch min-w-ps-touch items-center rounded-ps-sm px-1 font-bold text-ps-mut transition-colors duration-150 hover:text-ps-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or">
      {children}
    </button>
  )
}
