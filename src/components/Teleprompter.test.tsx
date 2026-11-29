// @vitest-environment jsdom
// Teleprompter na linguagem do palco (Parte 3, faixa C). Saiu de dentro do App.tsx sem mudar o que
// mostra: sem seções, esperando a seção, a seção atual com a letra, o progresso e o nome da música.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Teleprompter, type TeleprompterProps } from './Teleprompter'
import { oldLanguageClasses } from '../test/psLanguage'

afterEach(cleanup)

function abrir(props: Partial<TeleprompterProps> = {}) {
  const onClose = vi.fn()
  render(
    <Teleprompter
      songName="Grande é o Senhor" hasMarkers marker={{ label: 'Refrão', color: '#FF6B35', lyrics: 'Grande é o Senhor\ne mui digno de louvor' }}
      currentTime={30} duration={120} onClose={onClose} {...props}
    />,
  )
  return { onClose }
}

const texto = () => document.body.textContent ?? ''

describe('Teleprompter: nada some', () => {
  it('seção atual: selo com o nome na cor da seção e a letra grande', () => {
    abrir()
    const selo = screen.getByText('Refrão')
    expect(selo.style.color).toBe('rgb(255, 107, 53)')
    const letra = screen.getByRole('heading', { level: 1 })
    expect(letra.textContent).toBe('Grande é o Senhor\ne mui digno de louvor')
    expect(letra.className).toContain('whitespace-pre-wrap')
  })

  it('seção sem cor usa o verde de antes; sem letra mostra reticências', () => {
    abrir({ marker: { label: 'Verso' } })
    expect(screen.getByText('Verso').style.color).toBe('rgb(16, 185, 129)')
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('…')
  })

  it('sem seções marcadas diz isso; com seções e nenhuma atual, espera a próxima', () => {
    abrir({ hasMarkers: false, marker: null })
    expect(texto()).toContain('Nenhuma seção marcada nesta música.')
    cleanup()
    abrir({ marker: null })
    expect(texto()).toContain('Esperando a próxima seção...')
  })

  it('progresso da música e o nome dela embaixo', () => {
    abrir()
    expect(screen.getByRole('progressbar', { name: 'Posição na música' }).getAttribute('aria-valuenow')).toBe('25')
    expect(texto()).toContain('Grande é o Senhor')
    cleanup()
    abrir({ duration: 0, songName: null })
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0')
    expect(texto()).toContain('Nenhuma música aberta')
  })

  // Revisão macro BC (BC2-M7): a barra anda contínua, sem arredondar pro porcento inteiro (numa
  // música de 4 min, o arredondado pulava a cada 2,4 s).
  it('a barra anda sem arredondar: 10 s de 240 s é 4,17%', () => {
    abrir({ currentTime: 10, duration: 240 })
    const fill = screen.getByRole('progressbar').firstElementChild as HTMLElement
    expect(fill.style.width).toBe('4.17%')
  })

  it('o X fecha; nenhuma tecla é tratada aqui (Espaço e Esc continuam com o palco)', () => {
    const { onClose } = abrir()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar o teleprompter' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

// A letra sincronizada no teleprompter (pedido do dono, 2026-11-29): a frase cantada grande, a
// próxima menor embaixo, pelo tempo da música. Frases sintéticas.
describe('Teleprompter: a letra sincronizada', () => {
  const LRC = '[ti:Música Teste]\n[00:05.00]Primeira frase de teste\n[00:09.50]Segunda frase de teste\n[00:14.00]\n[00:20.00]Terceira frase depois do intervalo'
  const ver = (currentTime: number, extra: Partial<TeleprompterProps> = {}) => {
    cleanup()
    abrir({ lyricsSynced: LRC, currentTime, ...extra })
    return { agora: screen.getByRole('heading', { level: 1 }).textContent, proxima: document.querySelector('[data-teleprompter-next]')?.textContent ?? null }
  }

  it('a frase que está sendo cantada, grande, e a próxima menor embaixo, pelo tempo', () => {
    expect(ver(5)).toEqual({ agora: 'Primeira frase de teste', proxima: 'Segunda frase de teste' })
    expect(ver(9.4)).toEqual({ agora: 'Primeira frase de teste', proxima: 'Segunda frase de teste' })
    expect(ver(9.5)).toEqual({ agora: 'Segunda frase de teste', proxima: 'Terceira frase depois do intervalo' })
  })

  it('antes da primeira frase e no trecho sem letra, os três pontos; a próxima já aparece embaixo', () => {
    expect(ver(2)).toEqual({ agora: '…', proxima: 'Primeira frase de teste' })
    expect(ver(15)).toEqual({ agora: '…', proxima: 'Terceira frase depois do intervalo' })
    expect(ver(25)).toEqual({ agora: 'Terceira frase depois do intervalo', proxima: null })
  })

  it('o selo da seção continua em cima; sem seção marcada, a letra aparece assim mesmo', () => {
    ver(5)
    expect(screen.getByText('Refrão')).toBeTruthy()
    const semSecao = ver(5, { hasMarkers: false, marker: null })
    expect(semSecao.agora).toBe('Primeira frase de teste')
    expect(texto()).not.toContain('Nenhuma seção marcada nesta música.')
  })

  it('sem letra sincronizada (ou sem frase com texto), fica como hoje: a letra da seção', () => {
    for (const lyricsSynced of [null, '', '[ar:Artista]\n[00:03.00]']) {
      cleanup()
      abrir({ lyricsSynced })
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Grande é o Senhor\ne mui digno de louvor')
      expect(document.querySelector('[data-teleprompter-next]')).toBeNull()
    }
  })
})

describe('Teleprompter: linguagem do palco', () => {
  it('só classes da linguagem nova', () => {
    abrir()
    expect(oldLanguageClasses(document.body)).toEqual([])
  })
})
