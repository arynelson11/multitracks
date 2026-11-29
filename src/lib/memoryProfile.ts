// Perfil de pouca memória (juntar as faixas por família no celular e no iPad, T1 do plano de
// 2026-11-29). Regra pura de que aparelho é, mais a leitura do aparelho de agora. Ninguém chama
// ainda: a montagem por família (T3) liga só com o perfil.
//
// O teste do iPad é o mesmo do installPlatform: o iPadOS no Safari se apresenta como Mac, e a
// diferença é a tela de toque (maxTouchPoints maior que 1, o iPad dá 5). O teclado e o trackpad
// encaixados não mudam esse número, ao contrário do (pointer: coarse) do touchDevice, que vira fine.
import { isElectron } from './desktop'
import { installPlatformFrom } from './installPlatform'

export type DeviceClass = 'computador' | 'ipad' | 'celular'

// Chave de teste no armazenamento local: "on" liga o perfil e "off" desliga, em qualquer aparelho
// (o verify-pitch e o QA usam). Sem efeito no app de computador. Outro valor não força nada.
export const MEMORY_PROFILE_KEY = 'ps-memory-profile'

// O app de computador nunca entra no perfil, mesmo com toque emulado ou num user agent estranho.
const ELECTRON_UA = /\bElectron\//

/**
 * Classe do aparelho pelo user agent e pelos pontos de toque da tela. iPhone e iPod são celular;
 * iPad (e o iPadOS que se apresenta como Mac) é iPad; no Android, "Mobile" no user agent é celular
 * e sem ele é tablet, que fica na classe do iPad. Mac, Windows (mesmo com tela de toque), Linux e o
 * app de computador são computador. Furo conhecido: o tablet Android no "modo computador" do
 * Chrome manda user agent de Linux e fica como computador (sem o perfil, como hoje).
 */
export function deviceClass(ua: string, maxTouchPoints: number): DeviceClass {
  if (ELECTRON_UA.test(ua)) return 'computador'
  const platform = installPlatformFrom(ua, maxTouchPoints)
  if (platform === 'ios') return /iPhone|iPod/.test(ua) ? 'celular' : 'ipad'
  if (platform === 'android') return /Mobile/.test(ua) ? 'celular' : 'ipad'
  return 'computador'
}

// A chave de teste. Armazenamento que falta ou lança (aba privada) conta como sem chave.
function forcedProfile(): boolean | null {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(MEMORY_PROFILE_KEY)
  } catch {
    return null
  }
  if (raw === 'on') return true
  if (raw === 'off') return false
  return null
}

/**
 * O aparelho de agora está no perfil de pouca memória? Nunca no app de computador. Fora dele, a
 * chave de teste decide quando tem "on" ou "off"; sem ela, liga no iPad e no celular.
 */
export function lowMemoryProfile(): boolean {
  if (isElectron) return false
  const forced = forcedProfile()
  if (forced !== null) return forced
  if (typeof navigator === 'undefined') return false
  return deviceClass(navigator.userAgent ?? '', navigator.maxTouchPoints ?? 0) !== 'computador'
}
