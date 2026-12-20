// @vitest-environment jsdom
// A cifra no celular da banda acompanha o TOM do app (v1.4.31): o host manda a cifra como foi colada,
// o tom original e o TOM; a tela mostra a cifra no tom que o palco toca. Cifra inventada.
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FollowerView } from './FollowerView'
import { INITIAL_STATE, type FollowerState } from '../hooks/useLiveSync'

const CIFRA = 'Tom: E\n\n[Intro] E  B  C#m  A\n\nE              B\nUma frase inventada'

const BASE: FollowerState = { ...INITIAL_STATE, songName: 'Canção de teste', chords: CIFRA, originalKey: 'E', pitch: 0 }

const show = (state: FollowerState) => render(<FollowerView state={state} isConnected sendCommand={() => {}} />)
const cifra = () => document.querySelector('pre')?.textContent

afterEach(() => {
  cleanup()
  // A visão escolhida fica guardada no aparelho.
  localStorage.clear()
})

describe('celular da banda: a cifra no tom que o palco toca', () => {
  it('TOM em ORIG e a cifra no tom original: o texto de hoje', () => {
    show(BASE)
    expect(cifra()).toBe(CIFRA)
  })

  it('com o TOM em +3, a cifra sai em G e a linha "Tom:" mostra G', () => {
    show({ ...BASE, pitch: 3 })
    expect(cifra()).toBe('Tom: G\n\n[Intro] G  D  Em   C\n\nG              D\nUma frase inventada')
    expect(screen.getByText('G', { selector: 'span' })).toBeTruthy()
  })

  it('a cifra colada em outro tom vai pro tom do palco', () => {
    show({ ...BASE, chords: 'Tom: G\nG  D  Em  C', originalKey: 'E', pitch: 0 })
    expect(cifra()).toBe('Tom: E\nE  B  C#m A')
  })

  it('com letra e cifra, a aba Cifra mostra a transposta e a Letra fica igual', () => {
    show({ ...BASE, lyrics: 'Uma frase inventada', pitch: 1 })
    expect(cifra()).toBe('Uma frase inventada')
    fireEvent.click(screen.getByRole('tab', { name: 'CIFRA' }))
    expect(cifra()).toBe('Tom: F\n\n[Intro] F  C  Dm   Bb\n\nF              C\nUma frase inventada')
  })
})
