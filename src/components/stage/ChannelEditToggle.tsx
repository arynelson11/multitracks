import { cx } from '../ui'
import { Icon } from './icons'

// v5 .editch, com alvo de 44 px: o texto quebra em 2 linhas dentro da coluna em vez de vazar.
// Ligado (no EDITAR CANAIS) diz PRONTO em laranja, como na Parte 1 (Ruling T14-pronto). O texto
// muda com o estado, então o botão não leva aria-pressed (o leitor de tela ouve PRONTO).
const EDIT =
  'inline-flex min-h-ps-touch shrink-0 items-center justify-center gap-1.5 rounded-ps-sm px-2.5 py-1.5 text-center text-ps-micro leading-[1.2] font-extrabold tracking-[0.07em] select-none transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'
const EDIT_OFF = 'bg-ps-s2 text-ps-mut inset-ring inset-ring-ps-line hover:text-ps-bone'
const EDIT_ON = 'bg-ps-or-soft text-ps-or inset-ring inset-ring-ps-or-line'

/** Liga e desliga o EDITAR CANAIS: na mesa, no alto da coluna do PRINCIPAL; no palco de bolso, em cima dos canais. */
export function ChannelEditToggle({ on, onToggle, className }: { on: boolean; onToggle(): void; className?: string }) {
  return (
    <button type="button" data-on={on} onClick={onToggle} className={cx(EDIT, on ? EDIT_ON : EDIT_OFF, className)}>
      <Icon name={on ? 'check' : 'edit'} className="size-3" />
      <span>{on ? 'PRONTO' : 'EDITAR CANAIS'}</span>
    </button>
  )
}
