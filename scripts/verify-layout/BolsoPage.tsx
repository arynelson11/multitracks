// O palco de bolso de verdade, com os dados do estado; a aba vem de bolso.ts. Nada daqui entra no app.
import { LivreBadge } from '../../src/components/livre/LivreBadge'
import { savePocketTab } from '../../src/components/stage/pocket/pocketParts'
import { StagePocket } from '../../src/components/stage/pocket/StagePocket'
import { RepertoirePanel } from '../../src/components/stage/RepertoirePanel'
import { useStageViewport } from '../../src/components/stage/useStageViewport'
import { BOLSO, bolsoView } from './bolso'
import { ACTIONS, CLOCK, PADS, makePeaks, repertoireProps } from './fixture'

const peaks = makePeaks()
const MENU = ['Minhas separações', 'Importar do dispositivo', 'Criar metrônomo (infinito)', 'Renomear esta música', 'Trocar a capa']

export function BolsoPage({ estado }: { estado: string }) {
  const { layout } = useStageViewport()
  const c = BOLSO[estado]
  if (layout === 'mesa') return <p data-fora="">Nesta tela aparece a mesa.</p>
  savePocketTab(c.tab)
  // O aviso SAÍDAS é da placa de som e da escolha da saída, que o celular não tem: só nas telas maiores.
  const view = bolsoView(c)
  const livre = view.app.livre
  return (
    <StagePocket
      layout={layout} view={view} actions={ACTIONS} clock={CLOCK} peaks={peaks} pads={PADS} words={c.words ?? null}
      slots={{
        repertoire: <RepertoirePanel {...repertoireProps(true)} place="aba" badge={livre ? <LivreBadge used={livre.used} limit={livre.limit} onClick={ACTIONS.openLivreBadge} /> : undefined} />,
        tracksMenu: c.tracks ? (
          <div role="menu" aria-label="Faixas" className="mt-1 flex w-max max-w-[calc(100vw-32px)] flex-col gap-0.5 rounded-ps-xl bg-ps-pop p-1.5 shadow-ps-pop inset-ring inset-ring-ps-line-2">
            {MENU.map((t) => <button key={t} type="button" role="menuitem" className="flex min-h-ps-touch items-center px-3 text-ps-sm font-semibold text-ps-bone">{t}</button>)}
          </div>
        ) : null,
      }}
      keyboardEnabled={false} outputWarning={c.alert && layout !== 'bolso' && layout !== 'deitado' ? 'sink-timeout' : null}
    />
  )
}
