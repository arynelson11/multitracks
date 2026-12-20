// @vitest-environment jsdom
// As travas de linguagem dos painéis e das janelas da tela da Separação: nenhum travessão, nenhum
// "stems", nenhuma classe do visual antigo, e todo botão com 44 px de altura e nome.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { writeSepPrefs } from '../../../lib/separation/sepPrefs'
import { clickTrack, fakeSession, guideTrack, SIX } from '../../../test/fakeSeparationSession'
import { oldLanguageClasses } from '../../../test/psLanguage'
import type { SendOptions, StageLink, StudioPlan, StudioTool } from './contracts'
import { KeyPicker } from './KeyPicker'
import { SendDialog } from './SendDialog'
import { ToolPanel } from './ToolPanel'

const TRAVESSAO = String.fromCharCode(0x2014)
afterEach(() => { cleanup(); localStorage.clear() })

const PAID: StudioPlan = { download: true, cloud: true, voiceGuide: true, bpmDetection: true }
const FREE: StudioPlan = { download: false, cloud: false, voiceGuide: false, bpmDetection: false }
const EIGHT = [clickTrack(), guideTrack(), ...SIX]
const CUES = [{ id: 'c1', time: 4, label: 'Verso 1', file: 'Song Sections/Portugese - Verse 1.wav' }]

function checkScreen() {
  expect(oldLanguageClasses(document.body)).toEqual([])
  // As frases que informam ficam em mut (4,5:1 ou mais), nunca em dim.
  expect(document.querySelector('.text-ps-dim')).toBeNull()
  const texts = [document.body.textContent ?? '']
  for (const el of document.querySelectorAll('[title],[aria-label],[placeholder]')) for (const a of ['title', 'aria-label', 'placeholder']) texts.push(el.getAttribute(a) ?? '')
  for (const t of texts) {
    expect(t).not.toContain(TRAVESSAO)
    expect(t.toLowerCase()).not.toContain('stem')
  }
  for (const b of document.querySelectorAll('button')) {
    expect(b.textContent || b.getAttribute('aria-label') || b.getAttribute('aria-labelledby'), b.outerHTML).toBeTruthy()
    expect(b.className, b.outerHTML).toMatch(/(^|\s)(min-h-ps-touch|size-ps-touch|h-ps-touch|size-12|min-h-14)(\s|$)/)
    expect(b.className, b.outerHTML).toMatch(/focus-visible:outline-ps-or/)
  }
}

describe('linguagem dos painéis e das janelas', () => {
  it.each<[StudioTool, StudioPlan]>([['baixar', PAID], ['guia', PAID], ['bpm', PAID], ['baixar', FREE], ['guia', FREE], ['bpm', FREE]])('painel %s', (tool, plan) => {
    const session = fakeSession({ stems: EIGHT, guide: { cues: CUES, pending: true }, files: { downloadError: 'Erro ao baixar a faixa. Tenta de novo.' } })
    render(<ToolPanel tool={tool} session={session} plan={plan} isAdmin onBlocked={vi.fn()} onClose={vi.fn()} />)
    if (tool === 'guia') fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas (43)' }))
    checkScreen()
  })

  it('a janela da nuvem e o balão do tom', () => {
    render(<ToolPanel tool="baixar" session={fakeSession()} plan={PAID} isAdmin onBlocked={vi.fn()} onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'SALVAR NA NUVEM' }))
    render(<KeyPicker open anchorRef={{ current: null }} value="D" onPick={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    checkScreen()
  })

  it('a janela de levar, em cada estado', async () => {
    let options: SendOptions | null = null
    let end: (r: Awaited<ReturnType<StageLink['send']>>) => void = () => {}
    const stage = (has: boolean): StageLink => ({ has: () => has, send: (_, o) => new Promise((r) => { options = o; end = r }), update: async () => true, open: vi.fn() })
    const session = fakeSession({ stems: EIGHT, guide: { cues: CUES, pending: true } })
    render(<SendDialog open session={session} stage={stage(false)} onClose={vi.fn()} />)
    checkScreen()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'LEVAR' })) })
    act(() => options!.onProgress(2, 8))
    checkScreen()
    await act(async () => { end({ ok: false, error: { kind: 'internet', text: 'Sem internet.' } }) })
    checkScreen()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'TENTAR DE NOVO' })) })
    await act(async () => { end({ ok: true }) })
    checkScreen()
    cleanup()
    writeSepPrefs('sep_1', { taken: { click: 'outro.wav', guide: 'outra.wav', sections: '' } })
    render(<SendDialog open session={session} stage={stage(true)} onClose={vi.fn()} />)
    checkScreen()
  })

  it('nenhuma janela do navegador (alert, confirm) nas peças novas', () => {
    const dir = join(process.cwd(), 'src/components/separation/studio')
    const files = [...readdirSync(dir).map((f) => join(dir, f)), ...readdirSync(join(dir, 'panels')).map((f) => join(dir, 'panels', f))]
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
    expect(files.length).toBeGreaterThan(10)
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/\b(alert|confirm|prompt)\(/)
  })
})
