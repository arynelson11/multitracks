// Os textos da junção por família no palco (T4 do plano de 2026-11-29): a linha do mixer quando a
// música está com as famílias juntas, a do EDITAR CANAIS (o grupo não se edita no aparelho) e a do
// preparo, quando a música é montada de novo depois de a saída mudar. A frase do EDITAR CANAIS diz o
// aparelho pela plataforma: iPad (e o iPadOS que se apresenta como Mac), celular (iPhone, iPod,
// Android com "Mobile") ou tablet (Android sem "Mobile"); fora disso (a chave de teste num
// computador), "Neste aparelho".
import { installPlatformFrom } from './installPlatform'
import { deviceClass } from './memoryProfile'

export type FamilyDevice = 'iPad' | 'celular' | 'tablet'

export const FAMILY_MIXER_NOTE = 'Faixas juntas por família pra caber na memória deste aparelho.'
export const FAMILY_PREPARING_NOTE = 'Preparando as multitracks...'

/** O nome do aparelho pela plataforma, ou nulo no computador. */
export function familyDeviceFor(ua: string, maxTouchPoints: number): FamilyDevice | null {
  const cls = deviceClass(ua, maxTouchPoints)
  if (cls === 'celular') return 'celular'
  if (cls === 'ipad') return installPlatformFrom(ua, maxTouchPoints) === 'android' ? 'tablet' : 'iPad'
  return null
}

/** O aparelho de agora (sem navigator, nulo). */
export function familyDeviceNow(): FamilyDevice | null {
  if (typeof navigator === 'undefined') return null
  return familyDeviceFor(navigator.userAgent ?? '', navigator.maxTouchPoints ?? 0)
}

/** A frase do EDITAR CANAIS com as famílias juntas. */
export function familyEditNote(device: FamilyDevice | null): string {
  return `${device ? `No ${device}` : 'Neste aparelho'} as faixas ficam juntas por família pra caber na memória. Pra editar faixa por faixa, use o computador.`
}
