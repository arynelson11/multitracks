import type { SendDialogProps } from './contracts'

/** Lugar da janela de levar pro Multitracks, trocado pela peça de verdade no passo 6 do plano. */
export function SendDialog(p: SendDialogProps) {
  return p.open ? <div data-send-dialog="" /> : null
}
