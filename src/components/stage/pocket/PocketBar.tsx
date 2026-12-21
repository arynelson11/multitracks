import { useId } from 'react'
import type React from 'react'
import { LogOut, Music, Radio, Settings } from 'lucide-react'
import { useTwoTapConfirm } from '../../../hooks/useTwoTapConfirm'
import type { StageActions, StageView } from '../../../lib/stageContracts'
import { Led, cx } from '../../ui'
import { Icon } from '../icons'
import { useExclusiveArm } from '../panelDismiss'

export interface PocketBarProps {
  app: StageView['app']; editing: boolean
  /** No celular, com o MIXER na tela, o EDITAR é o EDITAR CANAIS. */
  editsChannels: boolean
  actions: Pick<StageActions, 'openTracks' | 'openLibrary' | 'toggleEditMode' | 'toggleChannelEditMode' | 'openHost' | 'openSettings' | 'goHome' | 'signOut'> & { openOutputSettings(): void }
  /** Aviso das saídas (o mesmo da mesa); nulo sem aviso. */
  alert: string | null
  /** O menu FAIXAS aberto, embaixo da barra. */
  tracksMenu: React.ReactNode
  className?: string
}

const ICON = 'size-[18px]'
// Desenho em cima e nome embaixo; lado a lado no iPad em pé, onde a barra é só dela. Cada um com a largura do nome
// (no mínimo 44 px) e a sobra dividida: os seis do celular cabem em 320 px.
const ITEM =
  'relative flex min-h-ps-touch min-w-ps-touch shrink-0 grow basis-auto flex-col items-center justify-center gap-[5px] rounded-ps-md px-1 text-ps-micro leading-none font-bold tracking-[0.02em] whitespace-nowrap select-none transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or max-[349px]:tracking-normal short:max-[739px]:tracking-normal group-data-[stage-pocket=pilha]/palco:flex-row group-data-[stage-pocket=pilha]/palco:gap-2'
const ITEM_OFF = 'text-ps-mut hover:text-ps-bone active:bg-ps-s1'
const ITEM_ON = 'bg-ps-or-soft text-ps-or inset-ring inset-ring-ps-or-line'

function Item({ on = false, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return <button {...rest} type="button" data-on={on ? 'true' : 'false'} className={cx(ITEM, on ? ITEM_ON : ITEM_OFF, className)} />
}

/**
 * A barra do app no palco de bolso: as mesmas saídas do palco da mesa (StageAppBar), cada uma com desenho e
 * nome. O INÍCIO é o PlayMark com a luz da internet. O SAIR pede um segundo toque: aqui ele fica do lado do
 * CONFIG, e um toque errado no meio do culto tiraria a pessoa do palco. REPERTÓRIOS é uma aba.
 */
export function PocketBar({ app, editing, editsChannels, actions, alert, tracksMenu, className }: PocketBarProps) {
  const exitId = useId()
  const exit = useTwoTapConfirm(() => actions.signOut())
  const exitArmed = exit.armedId === exitId
  useExclusiveArm(exitArmed, exitId, exit.disarm)
  return (
    <header data-pocket-bar="" className={cx('relative z-30 flex min-w-0 flex-col justify-center bg-ps-ink-0', className)}>
      <nav aria-label="Navegação do app" className="flex items-stretch gap-0.5 overflow-x-auto px-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-[349px]:gap-0 max-[349px]:px-0.5 short:max-[739px]:gap-0 short:max-[739px]:px-0.5">
        <Item data-tour="inicio" aria-label={`Início, ${app.online ? 'com internet' : 'sem internet'}`} title={app.online ? 'Volta pra tela inicial do app' : 'Sem internet. As músicas salvas no aparelho continuam tocando. Toque pra tela inicial do app.'} onClick={actions.goHome}>
          <span className="relative">
            <Icon name="mark" className={cx(ICON, 'text-ps-or')} />
            <span data-online={app.online ? 'true' : 'false'} aria-hidden="true" className={cx('absolute -right-1.5 -bottom-1 size-2.5 rounded-full border-2 border-ps-ink-0', app.online ? 'bg-ps-moss-hi' : 'bg-ps-dim')} />
          </span>
          INÍCIO
        </Item>
        <Item data-tour="biblioteca" aria-label="Biblioteca" title="Músicas da biblioteca na nuvem" onClick={actions.openLibrary}><Icon name="cloud" className={ICON} />BIBLIOTECA</Item>
        <Item data-tour="faixas" aria-label="Faixas" title="Importar faixas do aparelho ou criar um metrônomo" onClick={actions.openTracks}><Music aria-hidden="true" className={ICON} />FAIXAS</Item>
        <Item
          data-tour="editar" on={editing} aria-label={editsChannels ? 'Editar canais' : 'Editar'} aria-pressed={editing}
          title={editing ? 'Sair do modo EDITAR' : editsChannels ? 'EDITAR CANAIS: nome, papel, ordem e tirar' : 'Modo EDITAR: marcar seções e compasso'}
          onClick={editsChannels ? actions.toggleChannelEditMode : actions.toggleEditMode}
        ><Icon name={editing ? 'check' : 'edit'} className={ICON} />{editing ? 'PRONTO' : 'EDITAR'}</Item>
        {app.isDesktop && (
          <Item
            data-tour="host" on={app.hostActive} aria-label={app.hostActive ? 'Host (ligado)' : 'Host'}
            title={app.hostActive ? 'Modo Ao Vivo ligado' : 'Modo Ao Vivo: a banda acompanha pelo celular'} onClick={actions.openHost}
          ><Radio aria-hidden="true" className={ICON} />HOST</Item>
        )}
        <Item data-tour="config" aria-label="Configurações" title="Configurações" onClick={actions.openSettings}><Settings aria-hidden="true" className={ICON} />CONFIG</Item>
        <Item
          data-armed={exitArmed ? 'true' : 'false'} aria-label={exitArmed ? 'Toque de novo pra sair da conta' : 'Sair'} title={exitArmed ? 'Toque de novo pra sair da conta' : 'Sair da conta (pede um segundo toque)'}
          onClick={() => exit.press(exitId)} className={exitArmed ? 'bg-ps-alert text-ps-ink hover:text-ps-ink' : undefined}
        ><LogOut aria-hidden="true" className={ICON} />{exitArmed ? 'SAIR?' : 'SAIR'}</Item>
      </nav>
      {/* Largura zero na conta da coluna: no celular deitado a barra tem a largura dos itens, e o aviso quebra linha nela. */}
      {alert && (
        <button
          type="button" data-output-alert="" aria-label={`Saídas: ${alert} Abre as saídas nas Configurações.`} title={alert} onClick={actions.openOutputSettings}
          className="flex min-h-ps-touch w-0 min-w-full items-center justify-center gap-2 border-t border-ps-line px-3 py-1 text-left text-ps-sm leading-tight text-ps-alert focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ps-or"
        >
          <Led state="alert" size="sm" />
          <span className="min-w-0"><b className="font-extrabold tracking-[0.1em]">SAÍDAS</b> {alert}</span>
        </button>
      )}
      {tracksMenu && <div data-stage-tracks-menu="" className="absolute top-ps-touch left-2 z-50 short:max-h-[calc(100dvh-48px)] short:overflow-y-auto">{tracksMenu}</div>}
    </header>
  )
}
