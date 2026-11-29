// @vitest-environment jsdom
// O link externo no site (revisão da cifra, M9a): a aba nova abre sem o opener e sem o referrer, pra
// página de fora (a busca da cifra) não alcançar o app.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openExternalUrl } from './desktop'

afterEach(() => vi.restoreAllMocks())

describe('openExternalUrl no site', () => {
  it('abre a aba nova com noopener e noreferrer', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    openExternalUrl('https://www.google.com/search?q=teste')
    expect(open).toHaveBeenCalledWith('https://www.google.com/search?q=teste', '_blank', 'noopener,noreferrer')
  })
})
