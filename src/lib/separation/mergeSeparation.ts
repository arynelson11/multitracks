// Gravar só o que mudou (revisão da v1.4.34). A mesma separação pode estar aberta em duas telas (outra aba,
// o celular, o app de computador): quem grava leva o que ELA mudou desde que abriu, por cima do registro de
// agora, e o resto fica como está lá. Antes ia o registro inteiro, e sair de uma tela parada apagava o que
// a outra tinha gravado. Puro: sem React e sem rede.
import type { SavedSeparation, SavedStem } from '../../hooks/useSeparationLibrary'

type Content = Omit<SavedSeparation, 'id' | 'createdAt'>
type MixState = NonNullable<SavedStem['state']>

const TEXTS = ['songName', 'artist', 'bpm', 'songKey'] as const
const DEFAULT_MIX: MixState = { muted: false, soloed: false, volume: 1, pan: 0 }

const sameMix = (a: SavedStem['state'], b: SavedStem['state']): boolean => {
  const [x, y] = [{ ...DEFAULT_MIX, ...a }, { ...DEFAULT_MIX, ...b }]
  return x.muted === y.muted && x.soloed === y.soloed && x.volume === y.volume && x.pan === y.pan
}
const cuesKey = (c: Content['voiceCues']): string => JSON.stringify(c.map((x) => [x.time, x.label, x.file]))
const find = (list: readonly SavedStem[], id: string): SavedStem | undefined => list.find((s) => s.id === id)

/** Nada mudou entre o registro e a tela. A faixa que não está na lista da tela ainda está subindo: não conta. */
export function sameSeparation(record: Content, screen: Content): boolean {
  return TEXTS.every((k) => record[k] === screen[k]) && cuesKey(record.voiceCues) === cuesKey(screen.voiceCues)
    && screen.stems.every((s) => {
      const r = find(record.stems, s.id)
      return r !== undefined && r.url === s.url && sameMix(r.state, s.state) && (s.thumb === undefined || s.thumb === r.thumb)
    })
}

/** Uma faixa: o áudio, o nome e o mixer de quem mudou cada um; a miniatura é a do áudio que ficou. */
function mergeStem(base: SavedStem | undefined, mine: SavedStem, theirs: SavedStem): SavedStem {
  const audio = mine.url !== (base?.url ?? theirs.url) ? mine : theirs
  const thumb = audio.thumb ?? (mine.url === audio.url ? mine.thumb : undefined)
  const state = sameMix(mine.state, base?.state) ? theirs.state : mine.state
  return {
    id: theirs.id, url: audio.url,
    name: mine.name !== (base?.name ?? theirs.name) ? mine.name : theirs.name,
    color: mine.color !== (base?.color ?? theirs.color) ? mine.color : theirs.color,
    ...(state ? { state } : {}), ...(thumb ? { thumb } : {}),
  }
}

/** O registro novo: `mine` (a tela) só no que mudou desde `base` (como ela abriu), e `theirs` (o de agora) no resto. */
export function mergeSeparation(base: Content, mine: Content, theirs: SavedSeparation): SavedSeparation {
  const texts = Object.fromEntries(TEXTS.map((k) => [k, mine[k] === base[k] ? theirs[k] : mine[k]])) as Pick<Content, (typeof TEXTS)[number]>
  const kept = theirs.stems.map((t) => {
    const m = find(mine.stems, t.id)
    return m ? mergeStem(find(base.stems, t.id), m, t) : t
  })
  return {
    id: theirs.id, createdAt: theirs.createdAt, ...texts,
    voiceCues: cuesKey(mine.voiceCues) === cuesKey(base.voiceCues) ? theirs.voiceCues : mine.voiceCues,
    stems: [...kept, ...mine.stems.filter((m) => !find(theirs.stems, m.id))],
  }
}
