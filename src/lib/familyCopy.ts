// Os textos da junção por família no palco (T4 do plano de 2026-11-29): a linha do mixer quando a
// música está com as famílias juntas, a do EDITAR CANAIS (o grupo não se edita no aparelho) e a do
// preparo, quando a música é montada de novo depois de a saída mudar. A frase do EDITAR CANAIS diz o
// aparelho pela plataforma: iPad (e o iPadOS que se apresenta como Mac), celular (iPhone, iPod,
// Android com "Mobile") ou tablet (Android sem "Mobile"); fora disso (a chave de teste num
// computador), "Neste aparelho".
import { installPlatformFrom } from './installPlatform'
import { deviceClass, screenShortSideNow } from './memoryProfile'

export type FamilyDevice = 'iPad' | 'celular' | 'tablet'

export const FAMILY_MIXER_NOTE = 'Faixas juntas por família pra caber na memória deste aparelho.'
export const FAMILY_PREPARING_NOTE = 'Preparando as multitracks...'

/** O nome do aparelho pela plataforma (e pelo lado menor da tela, T5), ou nulo no computador. */
export function familyDeviceFor(ua: string, maxTouchPoints: number, screenShortSide?: number): FamilyDevice | null {
  const cls = deviceClass(ua, maxTouchPoints, screenShortSide)
  if (cls === 'celular') return 'celular'
  if (cls === 'ipad') return installPlatformFrom(ua, maxTouchPoints) === 'android' ? 'tablet' : 'iPad'
  return null
}

/** O aparelho de agora (sem navigator, nulo). */
export function familyDeviceNow(): FamilyDevice | null {
  if (typeof navigator === 'undefined') return null
  return familyDeviceFor(navigator.userAgent ?? '', navigator.maxTouchPoints ?? 0, screenShortSideNow())
}

/** A frase do EDITAR CANAIS com as famílias juntas. */
export function familyEditNote(device: FamilyDevice | null): string {
  return `${device ? `No ${device}` : 'Neste aparelho'} as faixas ficam juntas por família pra caber na memória. Pra editar faixa por faixa, use o computador.`
}

// Perfil de pouca memória (T5): a música grande demais pro aparelho (nem juntando cabe no teto) e a
// que derrubou a página no preparo da última vez. O aviso em âmbar onde a pessoa pediu a música (a
// Biblioteca, o importar, a separação) ou, na guardada do repertório, quando ela é escolhida.
export const TOO_BIG_NOTE = 'Essa música é grande demais pra este aparelho. No computador ela abre normal.'
export const CRASHED_NOTE = 'Essa música não coube na memória deste aparelho da última vez.'
export const RETRY_HELD_LABEL = 'Tentar abrir'

/** O aviso da música guardada sem abrir, pelo motivo. */
export function heldNote(reason: 'grande' | 'caiu'): string {
  return reason === 'grande' ? TOO_BIG_NOTE : CRASHED_NOTE
}
