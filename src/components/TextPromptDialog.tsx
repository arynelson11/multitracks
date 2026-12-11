// Pergunta de uma linha do próprio app (campo de texto + Salvar/Cancelar), no lugar do
// window.prompt: o app de computador (Electron) não tem prompt() e lança "prompt() is not
// supported", então renomear e criar o metrônomo infinito não faziam nada no Mac e no Windows.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type React from 'react'
import { Button } from './ui'
import { trapTab } from './ui/focusables'
import { hasOpenStageDialog } from './stage/stageDialogStack'

export interface TextPromptDialogProps {
  title: string
  /** Rótulo do campo (o que digitar). */
  label: string
  initialValue: string
  submitLabel?: string
  /** Teclado do celular e do tablet: 'numeric' pro BPM. */
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  /** Erro em português pro valor digitado (sem espaços nas pontas), ou nulo quando vale. */
  validate(value: string): string | null
  /** Valor sem espaços nas pontas, já validado. */
  onSubmit(value: string): void
  onCancel(): void
}

// Mesmos alvos de 44 px e tokens do palco novo; vale nos dois palcos (é um diálogo por cima de tudo).
const INPUT =
  'min-h-ps-touch w-full rounded-ps-md bg-ps-s1 px-3 text-ps-base text-ps-bone inset-ring inset-ring-ps-line-2 placeholder:text-ps-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ps-or'

/**
 * Diálogo com um campo: abre com o texto selecionado, Enter salva, Esc e o toque fora cancelam.
 * Valor inválido mostra o erro embaixo do campo e não fecha. O foco volta pra quem abriu ao fechar.
 * O Esc é tratado na captura da `window` (como no `StageDialog`): cancela só o diálogo, antes da
 * pilha dos painéis do palco (o REPERTÓRIOS aberto por baixo, de onde vem o lápis de renomear,
 * continua aberto) e dos atalhos (o pulo armado não é cancelado por baixo). Com uma janela do palco
 * aberta (a tela de limite, z-120, por cima deste diálogo, z-80), o Esc é dela: este cede a vez,
 * pra um Esc nunca fechar duas janelas. O Tab gira dentro do diálogo (como o `trapTab` do
 * `StageDialog`): o foco não sai pra os lápis do REPERTÓRIOS por baixo.
 */
export function TextPromptDialog({ title, label, initialValue, submitLabel = 'Salvar', inputMode, validate, onSubmit, onCancel }: TextPromptDialogProps) {
  const titleId = useId()
  const inputId = useId()
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(initialValue)
  const [error, setError] = useState<string | null>(null)
  const cancelRef = useRef(onCancel)
  useLayoutEffect(() => { cancelRef.current = onCancel })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Já tratado pela pilha das janelas do palco (defaultPrevented) ou janela do palco aberta: é dela.
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || hasOpenStageDialog()) return
      e.preventDefault()
      e.stopPropagation()
      cancelRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    inputRef.current?.focus()
    inputRef.current?.select()
    return () => { if (opener?.isConnected) opener.focus({ preventScroll: true }) }
  }, [])

  const submit = () => {
    const v = value.trim()
    const problem = validate(v)
    if (problem) { setError(problem); return }
    onSubmit(v)
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={onCancel}>
      <form
        role="dialog" aria-modal="true" aria-labelledby={titleId} noValidate
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); submit() }}
        onKeyDown={(e) => trapTab(e, e.currentTarget)}
        className="flex w-full max-w-sm flex-col gap-3 rounded-ps-xl bg-ps-pop p-4 font-ps-sans text-ps-bone shadow-ps-pop inset-ring inset-ring-ps-line-2"
      >
        {/* Título longo (o nome da música) quebra linha, nunca corta. */}
        <h2 id={titleId} className="text-ps-md font-bold text-pretty break-words">{title}</h2>
        <label htmlFor={inputId} className="text-ps-sm text-ps-mut">{label}</label>
        <input
          ref={inputRef} id={inputId} type="text" value={value} inputMode={inputMode}
          aria-invalid={error ? 'true' : undefined} aria-describedby={error ? errorId : undefined}
          onChange={(e) => { setValue(e.target.value); setError(null) }}
          className={INPUT}
        />
        {error && <p id={errorId} role="alert" className="text-ps-sm text-ps-alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button tone="ghost" onClick={onCancel}>Cancelar</Button>
          <Button type="submit" tone="primary">{submitLabel}</Button>
        </div>
      </form>
    </div>
  )
}
