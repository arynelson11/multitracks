// Ruling T18-foco: os controles do palco não pegam foco com toque ou clique, só pelo Tab. Saiu de
// dentro do StageShell (revisão da cifra, I1) pra valer também no Teleprompter, que o App desenha fora
// da casca do palco.
import type React from 'react'

/**
 * Controles do palco que não pegam foco com toque ou clique (Ruling T18-foco): o foco só chega
 * pelo Tab. Campo de texto continua pegando (é onde se digita).
 */
const POINTER_NO_FOCUS =
  'button, summary, [role="button"], [role="tab"], [role="radio"], [role="slider"], [role="switch"], [role="checkbox"], [role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]'
const TEXT_FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/**
 * Toque ou clique num botão ou controle do palco: segura o mousedown (o navegador não põe o foco
 * nele) e tira o foco de quem estava com ele. Assim o Espaço seguinte sempre toca ou pausa e nunca
 * reaperta o botão tocado (reapertar a seção armada cancelaria o pulo), e a seta do pedal troca de
 * seção em vez de mexer no fader que acabou de ser arrastado. O click, o arrasto (eventos de
 * ponteiro) e o duplo clique seguem normais; pelo Tab, Espaço e Enter continuam no botão.
 */
export function keepPointerFocusOff(e: React.MouseEvent): void {
  const el = e.target instanceof Element ? e.target : null
  if (!el || el.closest(TEXT_FIELD)) return
  const control = el.closest(POINTER_NO_FOCUS)
  if (!control) return
  e.preventDefault()
  const active = document.activeElement
  if (active instanceof HTMLElement && active !== document.body && !control.contains(active)) active.blur()
}
