// @vitest-environment jsdom
// O registro da separação do começo ao fim: o Separador, a lista (useSeparationLibrary) e a sessão de
// verdade, com um banco de mentira que demora. Nada que a pessoa fez se perde ao sair, reabrir, excluir ou
// abrir em outra tela (revisão da v1.4.34).
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { FakeCloud, FakeDevice, audioFile, cue, separation } from '../../hooks/separation/separationTestKit'
import { separationTable as table } from '../../hooks/separation/fakeSeparationTable'
import type { SavedSeparation } from '../../hooks/useSeparationLibrary'
import type { SeparationSession } from '../../hooks/useSeparationSession'
import type { SeparationStudioProps } from '../separation/studio/contracts'

interface Account { user: { id: string } | null; userPlan: string; isAdmin: boolean; loading: boolean }
const h = vi.hoisted(() => ({
  idb: new Map<string, unknown>(),
  account: null as unknown,
  setAccount: null as unknown,
  session: null as unknown,
}))
vi.mock('idb-keyval', () => ({ get: async (k: string) => h.idb.get(k), set: async (k: string, v: unknown) => { h.idb.set(k, v) } }))
vi.mock('../../lib/supabase', async () => ({
  supabase: { from: (await import('../../hooks/separation/fakeSeparationTable')).separationTable.from }, getAuthHeaders: async () => ({}),
}))
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => { const [a, set] = useState(h.account); useEffect(() => { h.setAccount = set }, []); return a },
}))
vi.mock('../../hooks/useLivre', () => ({ useLivre: () => ({ isLivre: false, canOpenSong: () => true, noteSongOpened: () => {}, limit: null, requestLimit: () => {}, closeLimit: () => {} }) }))
vi.mock('../../lib/r2', () => ({ uploadToR2: (folder: string, name: string, file: File) => cloud.upload(folder, name, file) }))
vi.mock('../PricingModal', () => ({ PricingModal: () => null }))
vi.mock('../livre/AdSlot', () => ({ AdSlot: () => null }))
vi.mock('../livre/LimitGate', () => ({ LimitGate: () => null }))
vi.mock('../../workers/separationWorker?worker&inline', () => ({ default: null }))
vi.mock('../../lib/separation/separatorClick', async (orig) => ({ ...(await orig<object>()), generateSeparatorClick: async () => device.createObjectURL(audioFile()) }))
// A sessão é a de verdade, montada como a tela monta; aqui só falta o desenho.
vi.mock('../separation/studio/SeparationStudio', async () => {
  const { useSeparationSession } = await import('../../hooks/useSeparationSession')
  return {
    SeparationStudio: function Tela(p: SeparationStudioProps) {
      h.session = useSeparationSession(p.source, { userId: p.userId, isAdmin: p.isAdmin, autoDetect: false, saveSeparation: p.saveSeparation })
      return <button type="button" data-sair="" onClick={p.onBack}>sair</button>
    },
  }
})

import { SeparatorStudio } from '../SeparatorStudio'

let device: FakeDevice
let cloud: FakeCloud
const PAID: Account = { user: { id: 'u1' }, userPlan: 'essencial_mensal', isAdmin: false, loading: false }
const SAVED = separation(['vocals', 'drums'], { bpm: '72' }) as SavedSeparation
const OLD_CLICK = { id: 'metronome', name: 'Click', url: 'https://r2/stems/u1/1_u1_sep_1_click_1700000000000.wav', color: '#e2e8f0', thumb: 'AAAA' }

beforeEach(() => {
  vi.useFakeTimers()
  h.idb.clear()
  h.account = PAID
  table.reset()
  device = new FakeDevice()
  cloud = new FakeCloud()
  vi.stubGlobal('AudioContext', device.Context)
  vi.stubGlobal('fetch', device.fetch)
  URL.createObjectURL = device.createObjectURL
  URL.revokeObjectURL = device.revokeObjectURL
  localStorage.clear()
  localStorage.setItem('sep_tour_seen', '1')
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null)
})
afterEach(async () => {
  cleanup()
  cloud.close()
  await vi.advanceTimersByTimeAsync(5000)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** O relógio anda; antes, uma volta curta pra a tela receber o que chegou e armar a espera dela. */
const wait = async (ms = 50) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(1) })
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
const mount = async () => {
  const view = render(<SeparatorStudio onClose={() => {}} stageBusy={{ isPlaying: false, isCountingIn: false }} userId="u1" userPlan="essencial_mensal" isAdmin={false} stage={null} />)
  await wait()
  return view
}
const session = () => h.session as SeparationSession
const card = (id = 'sep_1') => document.querySelector<HTMLElement>(`[data-separation-id="${id}"]`)
const open = async () => { fireEvent.click(card()!); await wait() }
const leave = () => fireEvent.click(document.querySelector('[data-sair]')!)
const remove = async () => {
  fireEvent.click(document.querySelector<HTMLElement>('[aria-label^="Excluir"]')!)
  await wait(400)
  fireEvent.click(document.querySelector<HTMLElement>('[aria-label^="Toque de novo para excluir"]')!)
}
const names = () => table.get('sep_1').stems.map((s) => s.id)

describe('sair e reabrir', () => {
  it('depressa, com a gravação da saída ainda no ar: abre como a pessoa deixou, e sair de novo não desfaz nada', async () => {
    table.save(SAVED)
    await mount()
    table.delay.write = 1000
    await open()
    act(() => session().guide.add({ label: 'Intro', file: 'Song Sections/Portugese - Intro.wav' }))
    act(() => session().setMeta({ songName: 'Nome certo' }))
    leave()
    await wait(300)
    await open()
    expect(session().meta.songName).toBe('Nome certo')
    expect(session().guide.cues).toHaveLength(1)
    await wait(3000)
    expect(session().save.state).toBe('salvo')
    leave()
    await wait(3000)
    expect(table.get('sep_1')).toMatchObject({ song_name: 'Nome certo' })
    expect(table.get('sep_1').voice_cues).toHaveLength(1)
  })

  it('sem internet na saída: a lista reabre com o que ele fez, e grava quando a rede volta', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    table.save(SAVED)
    await mount()
    await open()
    table.offline = true
    act(() => session().setMeta({ songName: 'Nome certo' }))
    leave()
    await wait(3000)
    await open()
    expect(session().meta.songName).toBe('Nome certo')
    await wait(1000)
    expect(session().save.state).toBe('falhou')
    table.offline = false
    await act(async () => { expect(await session().save.now()).toBe(true) })
    expect(table.get('sep_1').song_name).toBe('Nome certo')
    // Gravado, não fica mais nada esperando: reabrir é o registro.
    leave()
    await wait(1000)
    table.save({ ...SAVED, songName: 'Mudou em outra tela' })
    await open()
    expect(session().meta.songName).toBe('Nome certo')
  })

  it('só olhar não grava nada', async () => {
    table.save(SAVED)
    await mount()
    await open()
    await wait(3000)
    leave()
    await wait(3000)
    expect(table.log).toEqual([])
  })
})

describe('a mesma separação em outro lugar', () => {
  it('a cópia velha do aparelho, aberta antes de o plano chegar, não passa por cima da nuvem', async () => {
    // Na nuvem, o trabalho de verdade; no aparelho, a cópia de quando ela foi pra lá (o app nunca apaga).
    table.save({ ...SAVED, songName: 'Nome certo', voiceCues: [cue('a', 2)], stems: [...SAVED.stems, OLD_CLICK] })
    h.idb.set('sep__migrated_to_cloud_for_user:u1', '1')
    h.idb.set('sep__index', [{ ...SAVED, stems: SAVED.stems.map((s) => ({ ...s, thumb: undefined })) }])
    h.account = { user: null, userPlan: 'free', isAdmin: false, loading: true } satisfies Account
    await mount()
    await open()
    act(() => (h.setAccount as (a: Account) => void)(PAID))
    await wait(3000)
    act(() => session().setMeta({ artist: 'Mudei aqui' }))
    await wait(3000)
    leave()
    await wait(1000)
    expect(table.get('sep_1')).toMatchObject({ song_name: 'Nome certo', artist: 'Mudei aqui' })
    expect(table.get('sep_1').voice_cues).toHaveLength(1)
    expect(names()).toEqual(['vocals', 'drums', 'metronome'])
  })
})

describe('refazer o click e a voz guia', () => {
  it('enquanto o novo sobe, ou se ele não subir, o registro continua com o antigo', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    table.save({ ...SAVED, stems: [...SAVED.stems, OLD_CLICK] })
    await mount()
    await open()
    await act(async () => { expect(await session().click.generate()).toBe(true) })
    act(() => session().setMeta({ artist: 'Banda' }))
    await wait(2000)
    expect(table.get('sep_1').artist).toBe('Banda')
    expect(table.get('sep_1').stems.find((s) => s.id === 'metronome')?.url).toBe(OLD_CLICK.url)
    cloud.uploads[0].fail()
    await wait(2000)
    expect(table.get('sep_1').stems.find((s) => s.id === 'metronome')?.url).toBe(OLD_CLICK.url)
    // O próximo sobe: aí sim o novo entra no lugar.
    await act(async () => { await session().click.generate() })
    cloud.uploads[1].done()
    await wait(2000)
    expect(table.get('sep_1').stems.find((s) => s.id === 'metronome')?.url).toBe(cloud.uploads[1].url)
    expect(names()).toEqual(['vocals', 'drums', 'metronome'])
  })
})

describe('excluir', () => {
  it('com a gravação da saída ainda no ar: ela não volta', async () => {
    table.save(SAVED)
    await mount()
    table.delay = { read: 100, write: 2000, remove: 100 }
    await open()
    act(() => session().setMeta({ songName: 'Nome certo' }))
    leave()
    await wait(100)
    await remove()
    await wait(6000)
    expect(table.has('sep_1')).toBe(false)
    expect(card()).toBeNull()
  })

  it('um click que termina de subir depois, mesmo saindo e voltando ao Separador, não traz ela de volta', async () => {
    table.save(SAVED)
    const first = await mount()
    await open()
    await act(async () => { await session().click.generate() })
    leave()
    await wait(500)
    first.unmount()
    await wait(500)
    await mount()
    await remove()
    await wait(500)
    expect(table.has('sep_1')).toBe(false)
    cloud.uploads[0].done()
    await wait(1000)
    expect(table.has('sep_1')).toBe(false)
    expect(card()).toBeNull()
  })
})
