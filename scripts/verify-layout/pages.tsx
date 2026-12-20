// Páginas do Separador no verificador (Parte 3, faixa D): as vistas montadas só com props, sem
// Supabase nem motor, com o pior caso de texto. Medidas como as telas da faixa C. Nada daqui entra no app.
import { SeparatorHome } from '../../src/components/separator/SeparatorHome'
import { SeparatorOptions } from '../../src/components/separator/SeparatorOptions'
import { SeparatorProgress } from '../../src/components/separator/SeparatorProgress'
import { PROGRESS_COPY } from '../../src/components/separator/separatorCopy'
import { LIBRARY_DELETE_NAME, LIBRARY_EDIT, LIBRARY_ROWS, SEPARATIONS } from './pageFixtures'
import { LibraryView } from '../../src/components/library/LibraryView'
import { libraryCountText, libraryEmptyText } from '../../src/components/library/libraryRows'
import { INVALID_BPM_MESSAGE } from '../../src/lib/cloudBpm'
import { PricingView } from '../../src/components/pricing/PricingView'
import type { PricingCardView } from '../../src/components/pricing/PricingView'
import { PRICING_PLANS } from '../../src/components/pricing/pricingCatalog'
import { CloudSaveForm } from '../../src/components/separation/CloudSaveForm'
import { CLOUD_COPY } from '../../src/components/separation/toolsCopy'
import { StageDialog } from '../../src/components/stage/StageDialog'
import { Notice } from '../../src/components/ui'
import { CLOUD_FORM_PROPS } from './fixture'

const noop = () => {}

/**
 * O Separador em volta da tela da separação: a lista com 6 cartões (uma tira por faixa, com a
 * miniatura em quem tem), a lista vazia com a frase de erro no topo, as opções de quem paga, o
 * andamento na etapa de frase mais longa e a janela de publicar por cima da lista.
 */
export function SeparatorPage({ estado }: { estado: 'separador-inicio' | 'separador-vazio' | 'separador-opcoes' | 'separador-andamento' | 'separador-publicar' }) {
  if (estado === 'separador-opcoes') return <SeparatorOptions options={[2, 4, 6]} onBack={noop} onChoose={noop} />
  if (estado === 'separador-andamento') return <SeparatorProgress title={PROGRESS_COPY.title} subtitle={PROGRESS_COPY.subtitle} percent={84} detail={PROGRESS_COPY.steps.waiting} />
  const vazio = estado === 'separador-vazio'
  return (
    <>
      <SeparatorHome
        separations={vazio ? [] : SEPARATIONS} loading={false} onBack={noop} onPickFile={noop} onOpen={noop} onDelete={noop}
        notice={vazio ? <Notice tone="alert" role="alert">{PROGRESS_COPY.processError('')}</Notice> : null}
      />
      {estado === 'separador-publicar' && <StageDialog open title={CLOUD_COPY.title} onClose={noop}><CloudSaveForm {...CLOUD_FORM_PROPS} /></StageDialog>}
    </>
  )
}

/**
 * Biblioteca na Nuvem (Parte 3): a vista com as 8 músicas de pior caso, por cima do fundo do app.
 * Em `biblioteca-editar`, a edição aberta na primeira música, com a frase de erro, e no alto, presa
 * com a busca e as abas, a frase de espaço em disco (as duas juntas, Ruling INICIO-residuais). Em
 * `biblioteca-excluir` (inicio-1 M7), a lixeira aberta por cima: "Excluir da nuvem?" com o nome de
 * 80 caracteres no texto de antes. `biblioteca-carregando` e `biblioteca-vazia` são a lista
 * carregando e a aba Minhas Músicas vazia, como o LibraryModal manda (sem músicas na aba).
 */
export function LibraryPage({ estado }: { estado: 'biblioteca' | 'biblioteca-editar' | 'biblioteca-excluir' | 'biblioteca-carregando' | 'biblioteca-vazia' }) {
  const editing = estado === 'biblioteca-editar'
  const empty = estado === 'biblioteca-carregando' || estado === 'biblioteca-vazia'
  const tab = estado === 'biblioteca-vazia' ? 'personal' : 'platform'
  const query = empty ? '' : 'Senhor'
  const rows = empty ? [] : LIBRARY_ROWS
  return (
    <LibraryView
      open onClose={noop} onRefresh={noop} query={query} onQuery={noop} tab={tab} onTab={noop}
      loading={estado === 'biblioteca-carregando'} countText={libraryCountText(rows.length)}
      emptyText={empty ? libraryEmptyText(query, tab) : null}
      message={editing ? INVALID_BPM_MESSAGE : null}
      downloadNotice={editing ? 'Espaço em disco insuficiente. Por favor, libere pelo menos 150MB no dispositivo.' : null}
      rows={rows} anyDownloading={!empty} edit={editing ? LIBRARY_EDIT : null} savingEdit={false}
      onImport={noop} onCancel={noop} onEdit={noop} onEditChange={noop} onEditSave={noop} onEditClose={noop}
      onAskDelete={noop}
      confirmDelete={estado === 'biblioteca-excluir' ? { name: LIBRARY_DELETE_NAME, scope: 'cloud', busy: false } : null}
      onConfirmDelete={noop} onCancelDelete={noop}
    />
  )
}

/**
 * Planos (Parte 3): `planos` é quem já paga (Pro Mensal, o plano atual desligado, a linha da troca e o
 * aviso do pagamento aberto no navegador); `planos-oferta` é o Livre com a janela do primeiro mês
 * aberta (R$ 24,90 e R$ 59,90 nos mensais), o Studio Mensal abrindo o pagamento e a frase de erro.
 * `planos-troca` (inicio-2 Minor 7) é quem já paga com o "Trocar de plano?" aberto por cima e o pé
 * da janela com os três avisos juntos (o pagamento no navegador, a oferta que terminou e o erro).
 */
export function PlansPage({ estado }: { estado: 'planos' | 'planos-oferta' | 'planos-troca' }) {
  const oferta = estado === 'planos-oferta'
  const troca = estado === 'planos-troca'
  const cards: PricingCardView[] = PRICING_PLANS.map((p) => {
    const current = !oferta && p.planKey === 'essencial_mensal'
    const loading = oferta && p.planKey === 'pro_mensal'
    const offerPrice = oferta && p.planKey === 'essencial_mensal' ? 'R$ 24,90' : oferta && p.planKey === 'pro_mensal' ? 'R$ 59,90' : null
    return { ...p, offerPrice, current, loading, disabled: current || loading }
  })
  return (
    <PricingView
      open onClose={noop} switching={!oferta} currentName={oferta ? 'Livre' : 'Pro Mensal'} cards={cards}
      openedExternally={!oferta}
      pending={troca ? { name: 'Studio Anual', price: PRICING_PLANS[3].price, period: PRICING_PLANS[3].period } : null}
      onConfirmSwitch={noop} onCancelSwitch={noop}
      offerNote={troca ? 'A oferta do primeiro mês terminou. Você ainda pode assinar pelo preço normal.' : null}
      message={oferta || troca ? 'Não foi possível conectar com o servidor. Confira a internet e tente de novo.' : null}
      onChoose={noop}
    />
  )
}
