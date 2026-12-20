// As Anotações do painel REPERTÓRIOS nos celulares da banda (2026-12-20). Elas eram só do aparelho e
// passaram a ir no HOST_STATE, pra todo celular conectado ler. Puro: sem React.

/** Privacidade: a frase de quem escreve, a mesma nos dois palcos e na dica do tour. */
export const NOTES_SHARED_NOTE = 'No Modo Ao Vivo, quem está conectado no celular também vê.'

/** Teto das Anotações que vão pros celulares: o estado inteiro sai várias vezes por segundo, também pela nuvem. */
export const LIVE_NOTES_MAX = 4000

/** As Anotações no tamanho que vai pros celulares (o mesmo texto quando cabe), sem partir um emoji ao meio. */
export function cutLiveNotes(text: string): string {
  if (text.length <= LIVE_NOTES_MAX) return text
  const cut = text.slice(0, LIVE_NOTES_MAX)
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut
}
