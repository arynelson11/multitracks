// @vitest-environment jsdom
// Perfil de pouca memória (juntar as faixas por família, T1): que aparelho é, pela mesma regra de
// iPad do installPlatform, e a chave de teste ps-memory-profile, que nunca vale no app de computador.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deviceClass, forceGroupingNow, lowMemoryProfile, memoryClassNow, MEMORY_PROFILE_KEY, type DeviceClass } from './memoryProfile'
import { isTouchDevice } from './touchDevice'

const desktop = vi.hoisted(() => ({ isElectron: false }))
vi.mock('./desktop', () => ({
  get isElectron() { return desktop.isElectron },
}))

// iPadOS 13 em diante, no Safari, se apresenta igual ao Safari do Mac.
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const IPAD_CLASSIC = 'Mozilla/5.0 (iPad; CPU OS 12_5_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1'
const IPAD_CHROME = 'Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
const IPOD = 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1'
const ANDROID_PHONE = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const ANDROID_TABLET = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const ANDROID_FIREFOX_PHONE = 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0'
const ANDROID_FIREFOX_TABLET = 'Mozilla/5.0 (Android 14; Tablet; rv:132.0) Gecko/132.0 Firefox/132.0'
const MAC_SAFARI = IPAD_AS_MAC
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const ELECTRON_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) playback-studio/1.4.31 Chrome/130.0.6723.191 Electron/33.4.0 Safari/537.36'
const ELECTRON_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) playback-studio/1.4.31 Chrome/130.0.6723.191 Electron/33.4.0 Safari/537.36'

describe('deviceClass', () => {
  it.each<[string, string, number, DeviceClass]>([
    ['iPad no Safari, que se apresenta como Mac, com a tela de toque', IPAD_AS_MAC, 5, 'ipad'],
    // O teclado e o trackpad encaixados não mudam o maxTouchPoints (é da tela), ao contrário do
    // (pointer: coarse), que vira fine. O mesmo user agent e os mesmos 5 pontos: continua iPad.
    ['o mesmo iPad com teclado encaixado', IPAD_AS_MAC, 5, 'ipad'],
    ['iPad clássico (iPadOS 12, "iPad" no user agent)', IPAD_CLASSIC, 5, 'ipad'],
    ['iPad no Chrome', IPAD_CHROME, 5, 'ipad'],
    ['iPhone no Safari', IPHONE, 5, 'celular'],
    ['iPhone no Chrome', IPHONE_CHROME, 5, 'celular'],
    ['iPod', IPOD, 5, 'celular'],
    ['Android com "Mobile" (celular)', ANDROID_PHONE, 5, 'celular'],
    ['Android sem "Mobile" (tablet, a classe do iPad)', ANDROID_TABLET, 10, 'ipad'],
    ['Firefox no celular Android', ANDROID_FIREFOX_PHONE, 5, 'celular'],
    ['Firefox no tablet Android', ANDROID_FIREFOX_TABLET, 10, 'ipad'],
    ['Mac no Safari, sem tela de toque', MAC_SAFARI, 0, 'computador'],
    ['Mac no Chrome', MAC_CHROME, 0, 'computador'],
    ['Windows com tela de toque', WINDOWS, 10, 'computador'],
    ['Windows sem toque', WINDOWS, 0, 'computador'],
    ['Linux', LINUX, 0, 'computador'],
    // Furo conhecido: o tablet Android no "modo computador" do Chrome manda user agent de Linux e
    // fica sem o perfil, como hoje.
    ['tablet Android no modo computador (user agent de Linux)', LINUX, 10, 'computador'],
    ['app de computador no Mac', ELECTRON_MAC, 0, 'computador'],
    ['app de computador no Windows com tela de toque', ELECTRON_WINDOWS, 10, 'computador'],
    ['app de computador com toque emulado (user agent de Mac)', ELECTRON_MAC, 5, 'computador'],
    ['user agent vazio', '', 0, 'computador'],
  ])('%s: %s', (_caso, ua, touchPoints, expected) => {
    expect(deviceClass(ua, touchPoints)).toBe(expected)
  })
})

// T5 (minor M1 da T1): o iPhone em "Solicitar site para computador" manda o mesmo user agent do iPad
// (Mac com toque); o lado menor da tela separa os dois.
describe('deviceClass pelo lado menor da tela (T5)', () => {
  it('Mac com toque e tela estreita é celular; com tela de iPad (744 ou mais), iPad; sem a medida, como antes', () => {
    expect(deviceClass(IPAD_AS_MAC, 5, 390)).toBe('celular')
    expect(deviceClass(IPAD_AS_MAC, 5, 440)).toBe('celular')
    expect(deviceClass(IPAD_AS_MAC, 5, 744)).toBe('ipad')
    expect(deviceClass(IPAD_AS_MAC, 5, 810)).toBe('ipad')
    expect(deviceClass(IPAD_AS_MAC, 5)).toBe('ipad')
    expect(deviceClass(IPAD_AS_MAC, 5, 0)).toBe('ipad')
    expect(deviceClass(IPAD_AS_MAC, 5, Number.NaN)).toBe('ipad')
    // O resto não muda pela tela: o Mac sem toque, o iPhone, o Android e o app de computador.
    expect(deviceClass(MAC_SAFARI, 0, 390)).toBe('computador')
    expect(deviceClass(IPHONE, 5, 900)).toBe('celular')
    expect(deviceClass(ANDROID_TABLET, 10, 390)).toBe('ipad')
    expect(deviceClass(ELECTRON_MAC, 5, 390)).toBe('computador')
  })

  it('memoryClassNow lê a tela de agora: o iPhone como computador fica com o teto do celular', () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => IPAD_AS_MAC })
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => 5 })
    vi.stubGlobal('screen', { width: 390, height: 844 })
    try {
      expect(memoryClassNow()).toBe('celular')
      vi.stubGlobal('screen', { width: 1080, height: 810 })
      expect(memoryClassNow()).toBe('ipad')
    } finally {
      vi.unstubAllGlobals()
      Reflect.deleteProperty(navigator, 'userAgent')
      Reflect.deleteProperty(navigator, 'maxTouchPoints')
    }
  })
})

describe('lowMemoryProfile', () => {
  const setDevice = (ua: string, touchPoints: number) => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua })
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => touchPoints })
  }
  // Ponteiro fino, como no iPad com teclado ou trackpad.
  const setFinePointer = () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }),
    })
  }

  beforeEach(() => {
    desktop.isElectron = false
    localStorage.clear()
  })

  afterEach(() => {
    // Sem a propriedade própria, o navigator e o window voltam aos getters do jsdom.
    Reflect.deleteProperty(navigator, 'userAgent')
    Reflect.deleteProperty(navigator, 'maxTouchPoints')
    Reflect.deleteProperty(window, 'matchMedia')
    localStorage.clear()
  })

  it('liga no iPad e no celular pelo site', () => {
    setDevice(IPAD_AS_MAC, 5)
    expect(lowMemoryProfile()).toBe(true)
    setDevice(IPHONE, 5)
    expect(lowMemoryProfile()).toBe(true)
    setDevice(ANDROID_PHONE, 5)
    expect(lowMemoryProfile()).toBe(true)
  })

  it('liga no iPad com teclado, em que o (pointer: coarse) diz que não é tela de toque', () => {
    setDevice(IPAD_AS_MAC, 5)
    setFinePointer()
    expect(isTouchDevice()).toBe(false)
    expect(lowMemoryProfile()).toBe(true)
  })

  it('fica desligado no site no computador, também no Windows com tela de toque', () => {
    setDevice(MAC_CHROME, 0)
    expect(lowMemoryProfile()).toBe(false)
    setDevice(WINDOWS, 10)
    expect(lowMemoryProfile()).toBe(false)
  })

  it('a chave ps-memory-profile com on liga no computador e com off desliga no iPad', () => {
    expect(MEMORY_PROFILE_KEY).toBe('ps-memory-profile')
    setDevice(MAC_CHROME, 0)
    localStorage.setItem(MEMORY_PROFILE_KEY, 'on')
    expect(lowMemoryProfile()).toBe(true)
    setDevice(IPAD_AS_MAC, 5)
    localStorage.setItem(MEMORY_PROFILE_KEY, 'off')
    expect(lowMemoryProfile()).toBe(false)
    setDevice(IPHONE, 5)
    expect(lowMemoryProfile()).toBe(false)
  })

  it('outro valor na chave não força nada: vale o aparelho', () => {
    for (const value of ['', 'ON', 'sim', '1', 'true']) {
      localStorage.setItem(MEMORY_PROFILE_KEY, value)
      setDevice(MAC_CHROME, 0)
      expect(lowMemoryProfile()).toBe(false)
      setDevice(IPAD_AS_MAC, 5)
      expect(lowMemoryProfile()).toBe(true)
    }
  })

  it('no app de computador fica sempre desligado, com a chave on e até com user agent de iPad', () => {
    desktop.isElectron = true
    setDevice(ELECTRON_MAC, 0)
    expect(lowMemoryProfile()).toBe(false)
    localStorage.setItem(MEMORY_PROFILE_KEY, 'on')
    expect(lowMemoryProfile()).toBe(false)
    setDevice(IPAD_AS_MAC, 5)
    expect(lowMemoryProfile()).toBe(false)
  })

  it('o armazenamento que lança na leitura (aba privada) não derruba: vale o aparelho', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    setDevice(IPAD_AS_MAC, 5)
    expect(lowMemoryProfile()).toBe(true)
    setDevice(MAC_CHROME, 0)
    expect(lowMemoryProfile()).toBe(false)
  })

  it('sem navigator (fora do navegador) fica desligado', () => {
    vi.stubGlobal('navigator', undefined)
    try {
      expect(typeof navigator).toBe('undefined')
      expect(lowMemoryProfile()).toBe(false)
      expect(memoryClassNow()).toBe(null)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  // T3: a classe do teto e o "on-group" do cenário FAMILIA do verify-pitch.
  it('memoryClassNow: nulo fora do perfil; ipad ou celular pelo aparelho; ipad com a chave no computador', () => {
    setDevice(MAC_CHROME, 0)
    expect(memoryClassNow()).toBe(null)
    setDevice(IPAD_AS_MAC, 5)
    setFinePointer()
    expect(memoryClassNow()).toBe('ipad')
    setDevice(IPHONE, 5)
    expect(memoryClassNow()).toBe('celular')
    setDevice(ANDROID_TABLET, 10)
    expect(memoryClassNow()).toBe('ipad')
    setDevice(MAC_CHROME, 0)
    localStorage.setItem(MEMORY_PROFILE_KEY, 'on')
    expect(memoryClassNow()).toBe('ipad')
    localStorage.setItem(MEMORY_PROFILE_KEY, 'on-group')
    expect(memoryClassNow()).toBe('ipad')
    setDevice(IPHONE, 5)
    localStorage.setItem(MEMORY_PROFILE_KEY, 'off')
    expect(memoryClassNow()).toBe(null)
  })

  it('on-group liga o perfil e junta sempre; on, off, sem chave e os outros valores não forçam juntar', () => {
    setDevice(MAC_CHROME, 0)
    localStorage.setItem(MEMORY_PROFILE_KEY, 'on-group')
    expect(lowMemoryProfile()).toBe(true)
    expect(forceGroupingNow()).toBe(true)
    setDevice(IPAD_AS_MAC, 5)
    expect(forceGroupingNow()).toBe(true)
    localStorage.removeItem(MEMORY_PROFILE_KEY)
    expect(lowMemoryProfile()).toBe(true)
    expect(forceGroupingNow()).toBe(false)
    for (const value of ['on', 'off', '', 'ON', 'sim', '1', 'true', 'ON-GROUP', 'on-group ']) {
      localStorage.setItem(MEMORY_PROFILE_KEY, value)
      expect(forceGroupingNow(), value).toBe(false)
    }
  })

  it('on-group não vale no app de computador', () => {
    desktop.isElectron = true
    setDevice(ELECTRON_MAC, 0)
    localStorage.setItem(MEMORY_PROFILE_KEY, 'on-group')
    expect(lowMemoryProfile()).toBe(false)
    expect(memoryClassNow()).toBe(null)
    expect(forceGroupingNow()).toBe(false)
  })

  it('o armazenamento que lança na leitura não força juntar', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    setDevice(IPAD_AS_MAC, 5)
    expect(forceGroupingNow()).toBe(false)
    expect(memoryClassNow()).toBe('ipad')
  })
})
