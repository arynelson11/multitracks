// As partes do palco de bolso e a última que a pessoa abriu neste aparelho. Puro: sem React.

/** `secoes`: só no celular, onde uma parte aparece de cada vez; nas outras telas as seções ficam sempre à vista. */
export type PocketTab = 'secoes' | 'mixer' | 'repertorio' | 'pads' | 'letra'
const TABS: readonly PocketTab[] = ['secoes', 'mixer', 'repertorio', 'pads', 'letra']

/** As abas de cada desenho, na ordem da tela. */
export const tabsFor = (phone: boolean): readonly PocketTab[] => (phone ? TABS : TABS.slice(1))
/** A aba que aparece: a escolhida ou, sem ela neste desenho (girou o iPad nas seções), o mixer. */
export const shownTab = (chosen: PocketTab, phone: boolean): PocketTab => (chosen === 'secoes' && !phone ? 'mixer' : chosen)

const KEY = 'mt_palco_aba'
export function readPocketTab(): PocketTab {
  try {
    const v = localStorage.getItem(KEY) as PocketTab | null
    return v && TABS.includes(v) ? v : 'secoes'
  } catch { return 'secoes' }
}
export function savePocketTab(tab: PocketTab): void {
  try { localStorage.setItem(KEY, tab) } catch { /* aparelho sem espaço: só não lembra da próxima vez */ }
}
