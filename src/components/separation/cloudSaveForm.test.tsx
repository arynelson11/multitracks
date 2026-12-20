// @vitest-environment jsdom
import type React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { oldLanguageClasses } from '../../test/psLanguage'
import { CloudSaveForm } from './CloudSaveForm'

afterEach(cleanup)
const btn = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement

type CloudProps = React.ComponentProps<typeof CloudSaveForm>
const cloudProps = (over: Partial<CloudProps> = {}): CloudProps => ({
  channels: 5, name: 'Águas', artist: '', bpm: '72', songKey: 'D', cover: null, showBpm: true, isAdmin: false, publishGlobal: false,
  saving: false, progress: 0, status: '', onChange: vi.fn(), onSubmit: vi.fn(), ...over,
})

describe('CloudSaveForm', () => {
  it('publicar: campos, BPM só com showBpm, visibilidade só pro admin, capa escolhe e tira', () => {
    const p = cloudProps({ isAdmin: true })
    render(<CloudSaveForm {...p} />)
    expect(screen.getByText('Salvando projeto multi-faixa de 5 canais na sua biblioteca.')).toBeTruthy()
    const name = screen.getByLabelText('Música *') as HTMLInputElement
    expect(name.placeholder).toBe('ex: Águas Purificadoras')
    fireEvent.change(name, { target: { value: 'Outra' } }); expect(p.onChange).toHaveBeenCalledWith({ name: 'Outra' })
    fireEvent.change(screen.getByLabelText('Artista'), { target: { value: 'Hillsong' } }); expect(p.onChange).toHaveBeenCalledWith({ artist: 'Hillsong' })
    fireEvent.change(screen.getByLabelText('BPM (IA)'), { target: { value: '80' } }); expect(p.onChange).toHaveBeenCalledWith({ bpm: '80' })
    const key = screen.getByLabelText('Tom') as HTMLSelectElement
    expect(key.options).toHaveLength(12)
    fireEvent.change(key, { target: { value: 'G' } }); expect(p.onChange).toHaveBeenCalledWith({ songKey: 'G' })
    fireEvent.click(screen.getByRole('switch', { name: /Visibilidade global/ })); expect(p.onChange).toHaveBeenCalledWith({ publishGlobal: true })
    const cover = document.querySelector('input[type="file"]') as HTMLInputElement
    expect(cover.accept).toBe('image/*')
    const img = new File(['c'], 'capa.png', { type: 'image/png' })
    fireEvent.change(cover, { target: { files: [img] } }); expect(p.onChange).toHaveBeenCalledWith({ cover: img })
    fireEvent.click(btn('Salvar & publicar')); expect(p.onSubmit).toHaveBeenCalled()
    cleanup()
    const q = cloudProps({ cover: img, showBpm: false })
    render(<CloudSaveForm {...q} />)
    expect(screen.queryByLabelText('BPM (IA)')).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.getByText('capa.png')).toBeTruthy()
    fireEvent.click(btn('Tirar')); expect(q.onChange).toHaveBeenCalledWith({ cover: null })
  })

  it('publicar: salvando mostra Publicando..., o status e a barra; message aparece em alerta', () => {
    render(<CloudSaveForm {...cloudProps({ saving: true, progress: 40, status: 'Enviando Vocais pra nuvem (1 de 5)...' })} />)
    expect(screen.getByText('Publicando...')).toBeTruthy()
    expect(screen.getByText('Enviando Vocais pra nuvem (1 de 5)...')).toBeTruthy()
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40')
    expect(screen.queryByRole('button', { name: 'Salvar & publicar' })).toBeNull()
    cleanup()
    render(<CloudSaveForm {...cloudProps({ saving: true, progress: 100, status: 'Sucesso! Música publicada na nuvem.' })} />)
    expect(screen.getByText('Pronto!')).toBeTruthy()
    cleanup()
    render(<CloudSaveForm {...cloudProps({ message: 'Preencha o Nome da Música.' })} />)
    expect(screen.getByRole('alert').textContent).toBe('Preencha o Nome da Música.')
  })
})

describe('as ferramentas da Separação', () => {
  it('nenhum alert: as frases aparecem na tela', () => {
    const dir = join(process.cwd(), 'src/hooks/separation')
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.includes('.test.'))) {
      expect(readFileSync(join(dir, file), 'utf8'), file).not.toMatch(/\balert\(/)
    }
  })

  it('publicar na nuvem sem travessão e sem classe do visual antigo', () => {
    render(<CloudSaveForm {...cloudProps({ isAdmin: true })} />)
    expect(document.body.textContent).not.toContain(String.fromCharCode(0x2014))
    expect(oldLanguageClasses(document.body)).toEqual([])
  })
})
