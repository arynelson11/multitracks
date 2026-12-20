/** O comando da banda pro computador (useLiveSync). Quem decide se vale é o computador, pelo aparelho liberado. */
export type SendCommand = (action: string, extra?: { index?: number; id?: string; value?: number }) => void
