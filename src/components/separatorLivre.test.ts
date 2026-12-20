// Separador no Livre (Parte 3), conferido no texto do código como no appWiring.test.ts: o que não
// aparece montado. As regras que aparecem (cota, as 3 músicas do mês, tela de limite, Planos que
// esperam, anúncio do fim, opções do plano) são conferidas com ele montado em
// separator/separatorHandoff.test.tsx; a gravação com a data dela, na sessão (useSeparationSession).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
const sep = read('./SeparatorStudio.tsx')
const app = read('../App.tsx')
const TRAVESSAO = String.fromCharCode(0x2014)

describe('Separador no Livre', () => {
  it('a tela de opções não decide o plano sozinha: nenhum 2, 4 ou 6 fixo, sem cadeado e sem selo PRO', () => {
    // Quem decide é o separationStemOptions (plans.ts); a vista só mostra as opções que recebe.
    expect(sep).toMatch(/options=\{isAdmin \? ALL_STEM_COUNTS : separationStemOptions\(userPlan\)\}/)
    const view = read('./separator/SeparatorOptions.tsx')
    expect(view).toMatch(/options\.map\(/)
    expect(view).not.toMatch(/\b[246]\s*faixas|<Lock\b|planTier\(|>PRO</)
    expect(view).not.toContain(TRAVESSAO)
  })

  it('o motor que conta é o da tela da separação junto com o do palco atrás (R12), e os minutos do Ao Vivo só correm no App', () => {
    expect(sep).toMatch(/const busy: EngineBusy = \{ isPlaying: isPlaying \|\| stageBusy\.isPlaying, isCountingIn: stageBusy\.isCountingIn \};/)
    expect(sep).toMatch(/useLivre\(\{ userId, plan: userPlan, isAdmin, busy, liveActive: false, onLiveExpired: \(\) => \{\} \}\)/)
    expect(app).toMatch(/const stageBusy = useMemo\(\(\) => \(\{ isPlaying, isCountingIn \}\), \[isPlaying, isCountingIn\]\)/)
    expect(app).toMatch(/<SeparatorStudio [^>]*stageBusy=\{stageBusy\}/)
  })

  // Revisão macro 1b (parte 2, M4): a conta, o plano e o papel vêm do App, que só passa do
  // carregando com eles lidos. O Separador não tem useAuth próprio (que começava em Livre até ler
  // o perfil e, com a rede lenta, abria separação de mês anterior sem contar).
  it('a conta, o plano e o papel vêm do App, sem useAuth próprio', () => {
    expect(app).toMatch(/<SeparatorStudio [^>]*userId=\{user\?\.id \?\? null\} userPlan=\{userPlan\} isAdmin=\{isAdmin\}/)
    expect(sep).toMatch(/userId: string \| null;\s*userPlan: string;\s*isAdmin: boolean;/)
    expect(sep).not.toMatch(/\buseAuth\b/)
  })

  // Revisão da v1.4.26 (M2): com um lugar só, a separação que termina não fecha nem recomeça os Planos.
  it('os Planos e a tela de limite têm um lugar só, por cima de todas as telas', () => {
    expect(sep.match(/<PricingModal /g)).toHaveLength(1)
    expect(sep.match(/<LimitGate /g)).toHaveLength(1)
    expect(sep).toMatch(/<PricingModal isOpen=\{isPricingOpen\} onClose=\{\(\) => setIsPricingOpen\(false\)\} hideOffer=\{hidePlansOffer\} \/>/)
    expect(sep).toMatch(/<LimitGate key=\{livre\.limit\}/)
    // Um retorno só: nenhuma tela sai por fora deles.
    expect(sep.slice(sep.indexOf('memo(function SeparatorStudio')).match(/\n {2}return \(/g)).toHaveLength(1)
  })
})
