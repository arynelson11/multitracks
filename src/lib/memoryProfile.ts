// Perfil de pouca memória (juntar as faixas por família no celular e no iPad, T1 do plano de
// 2026-11-29). Regra pura de que aparelho é, mais a leitura do aparelho de agora. O motor
// (useAudioEngine) chama no começo da restauração e do carregamento: com o perfil, a música passa
// pela montagem por família (src/audio/songAssembly.ts, T3).
//
// O teste do iPad é o mesmo do installPlatform: o iPadOS no Safari se apresenta como Mac, e a
// diferença é a tela de toque (maxTouchPoints maior que 1, o iPad dá 5). O teclado e o trackpad
// encaixados não mudam esse número, ao contrário do (pointer: coarse) do touchDevice, que vira fine.
import { isElectron } from './desktop'
import { installPlatformFrom } from './installPlatform'
import type { MemoryClass } from './memoryBudget'

export type DeviceClass = 'computador' | 'ipad' | 'celular'

// Chave de teste no armazenamento local: "on" liga o perfil e "off" desliga, em qualquer aparelho
// (o verify-pitch e o QA usam). "on-group" (T3) liga o perfil e junta as famílias sempre, mesmo com
// a música cabendo no teto: o cenário FAMILIA do verify-pitch usa faixas curtas, que sempre cabem.
// Sem efeito no app de computador. Outro valor não força nada.
export const MEMORY_PROFILE_KEY = 'ps-memory-profile'

// O app de computador nunca entra no perfil, mesmo com toque emulado ou num user agent estranho.
const ELECTRON_UA = /\bElectron\//

// O lado menor da tela de um iPad tem 744 px ou mais (o iPad mini); o de um iPhone, até uns 440.
const PHONE_MAX_SHORT_SIDE = 600

/**
 * Classe do aparelho pelo user agent e pelos pontos de toque da tela. iPhone e iPod são celular;
 * iPad (e o iPadOS que se apresenta como Mac) é iPad; no Android, "Mobile" no user agent é celular
 * e sem ele é tablet, que fica na classe do iPad. Mac, Windows (mesmo com tela de toque), Linux e o
 * app de computador são computador. Furo conhecido: o tablet Android no "modo computador" do
 * Chrome manda user agent de Linux e fica como computador (sem o perfil, como hoje).
 *
 * `screenShortSide` (o lado menor da tela, em px CSS; T5): o iPhone em "Solicitar site para
 * computador" se apresenta como o iPad (Mac com toque); com o lado menor abaixo de 600 px ele volta
 * a ser celular. Sem a medida, como antes.
 */
export function deviceClass(ua: string, maxTouchPoints: number, screenShortSide?: number): DeviceClass {
  if (ELECTRON_UA.test(ua)) return 'computador'
  const platform = installPlatformFrom(ua, maxTouchPoints)
  if (platform === 'ios') {
    if (/iPhone|iPod/.test(ua)) return 'celular'
    return screenShortSide !== undefined && Number.isFinite(screenShortSide) && screenShortSide > 0 && screenShortSide < PHONE_MAX_SHORT_SIDE ? 'celular' : 'ipad'
  }
  if (platform === 'android') return /Mobile/.test(ua) ? 'celular' : 'ipad'
  return 'computador'
}

type ForcedProfile = 'on' | 'off' | 'on-group'

// A chave de teste. Armazenamento que falta ou lança (aba privada) conta como sem chave.
function forcedProfile(): ForcedProfile | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(MEMORY_PROFILE_KEY)
  } catch {
    return null
  }
  return raw === 'on' || raw === 'off' || raw === 'on-group' ? raw : null
}

/** O lado menor da tela de agora, em px CSS (sem `screen`, nada). */
export function screenShortSideNow(): number | undefined {
  if (typeof screen === 'undefined') return undefined
  const side = Math.min(screen.width, screen.height)
  return Number.isFinite(side) && side > 0 ? side : undefined
}

// O aparelho de agora pelo navigator e pela tela (sem navigator, computador).
function deviceNow(): DeviceClass {
  if (typeof navigator === 'undefined') return 'computador'
  return deviceClass(navigator.userAgent ?? '', navigator.maxTouchPoints ?? 0, screenShortSideNow())
}

/**
 * O aparelho de agora está no perfil de pouca memória? Nunca no app de computador. Fora dele, a
 * chave de teste decide quando tem "on", "on-group" ou "off"; sem ela, liga no iPad e no celular.
 */
export function lowMemoryProfile(): boolean {
  if (isElectron) return false
  const forced = forcedProfile()
  if (forced !== null) return forced !== 'off'
  if (typeof navigator === 'undefined') return false
  return deviceNow() !== 'computador'
}

/**
 * A classe do teto de memória do aparelho de agora (CEILING_MB em memoryBudget.ts), ou nulo fora do
 * perfil. Com a chave de teste ligando o perfil num computador, vale o teto do iPad (Ruling T1-chave).
 */
export function memoryClassNow(): MemoryClass | null {
  if (!lowMemoryProfile()) return null
  const cls = deviceNow()
  return cls === 'computador' ? 'ipad' : cls
}

/**
 * Juntar as famílias mesmo com a música cabendo: só com a chave de teste em "on-group" (o cenário
 * FAMILIA do verify-pitch) e nunca no app de computador. No uso normal, juntar depende da conta.
 */
export function forceGroupingNow(): boolean {
  return !isElectron && forcedProfile() === 'on-group'
}
