// O que o celular da banda guarda no aparelho de cada músico: a visão escolhida e a marca das
// Anotações que ele já abriu. Sem armazenamento (modo privado, cota), vale só enquanto a tela está
// aberta. O endereço é http://<IP do computador>:<porta>: se o IP muda, o navegador trata como outro
// site e a escolha começa de novo.

export type FollowerViewId = 'section' | 'lyrics' | 'chords' | 'setlist' | 'notes'

/** As visões na ordem das abas. */
export const FOLLOWER_VIEWS: readonly FollowerViewId[] = ['section', 'lyrics', 'chords', 'setlist', 'notes']

const VIEW_KEY = 'ps-follower-view'
const NOTES_KEY = 'ps-follower-notes-seen'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Sem armazenamento: a escolha vale só nesta abertura.
  }
}

/** A visão guardada, ou nulo (nunca escolheu, ou um valor que não é uma visão de hoje). */
export function readView(): FollowerViewId | null {
  const saved = read(VIEW_KEY)
  return FOLLOWER_VIEWS.find((v) => v === saved) ?? null
}

export const saveView = (view: FollowerViewId): void => write(VIEW_KEY, view)

export const readSeenNotes = (): string | null => read(NOTES_KEY)
export const saveSeenNotes = (mark: string): void => write(NOTES_KEY, mark)

/**
 * Marca do texto das Anotações (o tamanho e um FNV-1a de 32 bits): diz se mudou sem deixar no
 * celular dos outros o que está escrito nelas.
 */
export function notesMark(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return `${text.length}-${(h >>> 0).toString(36)}`
}

/**
 * A visão que aparece. LETRA numa música sem letra mostra a cifra dela, e o contrário, como sempre
 * foi (quem está tocando não para pra trocar de aba); se a pessoa tocou na aba nesta música
 * (`picked`), vale a aba, com a frase de vazio. As outras visões nunca trocam sozinhas.
 */
export function shownView(choice: FollowerViewId, has: { lyrics: boolean; chords: boolean; picked: boolean }): FollowerViewId {
  if (has.picked) return choice
  if (choice === 'lyrics' && !has.lyrics && has.chords) return 'chords'
  if (choice === 'chords' && !has.chords && has.lyrics) return 'lyrics'
  return choice
}
