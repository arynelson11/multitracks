// Configurações > Holyrics (desenho 2026-11-28): ligar, o endereço, o código de acesso (escondido)
// e o "Testar conexão", com a resposta em palavras simples embaixo. A mesma linha mostra o último
// estado que o palco deixou (conectado ou o erro), nunca um aviso por cima do palco. Só no app de
// computador; no site, a frase. O que se digita grava na hora, na chave própria deste computador.
import { useId, useState, useSyncExternalStore } from 'react'
import { Button, Notice, Switch, TextField } from '../ui'
import type { HolyricsAction, HolyricsResult } from '../../lib/holyrics/request'
import {
  getHolyricsStatus, HOLYRICS_TEXTS, holyricsCallVia, readHolyricsSettings, setHolyricsStatus, subscribeHolyricsSettings,
  subscribeHolyricsStatus, testHolyricsConnection, writeHolyricsSettings, type HolyricsSettings,
} from '../../lib/holyrics/settings'

export interface HolyricsSectionProps {
  /** App de computador (Electron). No site, só a frase do app de computador. */
  desktop: boolean
  /** O canal do app de computador (`window.playbackDesktop.holyricsCall`). */
  bridgeCall?: (i: { address: string; token: string; action: HolyricsAction; body?: unknown }) => Promise<HolyricsResult>
}

export function HolyricsSection({ desktop, bridgeCall }: HolyricsSectionProps) {
  const titleId = useId()
  const settings = useSyncExternalStore(subscribeHolyricsSettings, readHolyricsSettings, readHolyricsSettings)
  const status = useSyncExternalStore(subscribeHolyricsStatus, getHolyricsStatus, getHolyricsStatus)
  const [testing, setTesting] = useState(false)

  // Endereço ou código novos: a resposta antiga não vale mais pra eles.
  const update = (patch: Partial<HolyricsSettings>, clearStatus: boolean) => {
    writeHolyricsSettings({ ...readHolyricsSettings(), ...patch })
    if (clearStatus) setHolyricsStatus(null)
  }

  const test = async () => {
    if (!bridgeCall || testing) return
    setTesting(true)
    try {
      setHolyricsStatus(await testHolyricsConnection(holyricsCallVia(bridgeCall, readHolyricsSettings())))
    } finally {
      setTesting(false)
    }
  }

  return (
    <section aria-labelledby={titleId} data-settings-holyrics="" className="flex flex-col gap-3">
      <h3 id={titleId} className="text-ps-base font-bold text-ps-bone">Holyrics</h3>
      {!desktop ? (
        <p className="text-ps-base leading-snug text-pretty text-ps-mut">{HOLYRICS_TEXTS.webOnly}</p>
      ) : (
        <>
          <Switch label="Ligar ao Holyrics" checked={settings.enabled} onChange={(enabled) => update({ enabled }, false)} />
          <TextField
            label="Endereço do Holyrics"
            value={settings.address}
            onChange={(e) => update({ address: e.target.value }, true)}
            placeholder="127.0.0.1:8091"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
          />
          <TextField
            label="Código de acesso"
            type="password"
            value={settings.token}
            onChange={(e) => update({ token: e.target.value }, true)}
            autoComplete="off"
            spellCheck={false}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => { void test() }} disabled={testing || !bridgeCall} aria-busy={testing || undefined}>
              Testar conexão
            </Button>
          </div>
          <div role="status" aria-live="polite">
            {status && <Notice tone={status.ok ? 'info' : 'alert'}>{status.text}</Notice>}
          </div>
        </>
      )}
    </section>
  )
}
