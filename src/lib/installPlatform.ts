// Em que aparelho o app roda e se ele foi aberto pela tela de início (a instalação do site como app).
// Saiu de src/hooks/usePWAInstall.ts sem mudar nada (v1.4.27-fix, item 5): a Biblioteca também usa,
// pra pedir a tela acesa no iPhone e no iPad aberto pela tela de início.

export type InstallPlatform = 'ios' | 'android' | 'desktop'

// A regra pura, pelo user agent e pelos pontos de toque da tela. Também é a base do perfil de pouca
// memória (src/lib/memoryProfile.ts), pra o teste do iPad ficar num lugar só.
export function installPlatformFrom(ua: string, maxTouchPoints: number): InstallPlatform {
  // iPadOS no Safari se apresenta como Mac; a diferença é ter tela de toque.
  const isIPadOS = /Macintosh/.test(ua) && maxTouchPoints > 1
  if (/iPhone|iPad|iPod/.test(ua) || isIPadOS) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

export function detectInstallPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop'
  return installPlatformFrom(navigator.userAgent, navigator.maxTouchPoints)
}

export function isRunningInstalled(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}
