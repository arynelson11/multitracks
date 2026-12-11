// A montagem da música no perfil de pouca memória (faixas juntas por família no celular e no iPad,
// T3 do plano de 2026-11-29). O motor chama daqui, só no perfil, no começo dos dois laços que viram
// faixas em canais (a restauração do repertório e o carregamento novo, useAudioEngine.ts); fora do
// perfil (o computador e o app de computador) nada daqui roda.
//
// Uma faixa por vez: lê, decodifica, soma no grupo da família e solta antes da próxima, então o
// aparelho nunca segura mais que uma faixa decodificada solta. Junta só quando o motor diz que a
// música faixa por faixa não cabe (`shouldGroup`, pela conta do memoryBudget.ts). Click e Guia, e a
// família de uma faixa só, ficam sozinhos (familyGroups.ts).
//
// O som não muda (levantamento, seção 3, "a lei de pan dos grupos"): o StereoPannerNode usa uma lei
// pra entrada de 1 canal e outra pra de 2, então o grupo é montado pela classe da saída. No lado fixo
// ("Click e Guia separados", o trocado, "Tudo junto" com o pan automático) a VS vai inteira pra um
// lado: o grupo tem 1 lado com a soma de cada faixa (a mono como está, a estéreo como E + D) e o
// panner de 1 canal leva tudo pro lado da VS. No knob ("Tudo junto" sem o pan automático, a VS de
// "4 ou mais") o grupo tem 2 lados, com cada faixa já passada pela lei do pan dela (o knob salvo), e
// o panner do grupo no centro deixa passar igual. Volume e mute de cada faixa entram assados na soma
// (a faixa muda não entra); o Solo não (Solo salvo numa faixa calaria as outras famílias a sessão
// inteira, sem como desfazer no grupo). Com o fader do grupo em 1, a soma é a mistura de hoje.
//
// A faixa sozinha estéreo com os dois lados iguais fica com 1 lado (metade do peso) e o panner dela
// em 2 canais explícito: o navegador copia o lado único pros dois e a lei continua a do estéreo,
// sem mudar o som. A faixa que já era mono no arquivo segue com o ajuste de hoje (panner de 1 canal).
import type { Channel, FamilyAssembly } from '../types'
import { resolveChannelRole } from '../lib/channelNames'
import { GROUPS, groupChannelId, groupMemberOf, planGroups, type GroupKey } from '../lib/familyGroups'
import type { PanClass } from '../lib/memoryBudget'
import type { FamilyMix, SavedChannel } from '../lib/repertoireSchema'

export interface TrackSource {
  /** A faixa como está no registro (na restauração) ou no registro provisório (no carregamento). */
  saved: SavedChannel
  /** Lê os bytes da faixa na hora de decodificar, uma por vez. Nulo: sem arquivo (fica de fora). */
  read: () => Promise<ArrayBuffer | null>
}

/** O canal pronto pra ligar no grafo: o Channel sem os nós, mais o jeito do panner. */
export type ChannelSpec = Omit<Channel, 'gainNode' | 'pannerNode' | 'sourceNode' | 'file'> & {
  /** Faixa estéreo de lados iguais guardada com 1 lado: panner em 2 canais explícito (a lei do estéreo). */
  upmix: boolean
}

/** A primeira faixa que decodificou: os bytes do arquivo (antes do decode) e os lados do áudio. */
export interface FirstTrack { encodedBytes: number; sides: number }

export interface AssembleInput {
  /** O id final da música: o id do grupo é `<id da música>:grupo:<chave>` (groupChannelId). */
  songId: string
  tracks: readonly TrackSource[]
  panClass: PanClass
  ctx: BaseAudioContext
  /** Cede a vez à tela (makeSliceYield): devolve uma promessa quando o pedaço de trabalho passou do tempo. */
  yieldSlice?: () => Promise<void> | null
  /**
   * Juntar as famílias? Chamado uma vez, com a duração (s) da primeira faixa que decodificou e o
   * tamanho do arquivo dela e os lados (`first`), pra quem chama estimar a maior faixa pelo maior
   * arquivo (a primeira pode ser um click curto).
   */
  shouldGroup: (firstSeconds: number, first?: FirstTrack) => boolean
  /**
   * Grande demais pro aparelho, nem juntando (T5)? Chamado uma vez, na primeira faixa que decodificou,
   * antes de qualquer outra coisa com ela: verdadeiro para a montagem ali, sem ler as outras faixas.
   */
  tooBig?: (firstSeconds: number, first?: FirstTrack) => boolean
  /** A mistura salva dos grupos (familyMix do registro): fader, mute, pan e saída de cada um. */
  familyMix?: FamilyMix
  /** Tom da faixa principal (a primeira Normal que decodifica, como o pickMainChannel), antes de ela ser solta. */
  keyOf?: (buffer: AudioBuffer) => string | null
  /** Andamento (feitas, total): uma a mais por faixa, também a que falha. */
  onProgress?: (done: number, total: number) => void
  /** Faixa que não decodificou (o motor escreve no console, como antes). */
  onTrackError?: (saved: SavedChannel, error: unknown) => void
  /**
   * A faixa que não decodificou continua nas originais? Na restauração, sim: o membro de grupo fica no
   * registro e tenta de novo na próxima abertura. No carregamento novo, não: o arquivo dela sai do disco.
   */
  keepFailed: boolean
  /** Liga o canal no grafo: panner, ganho pela regra central (com a lista inteira) e o barramento do papel. */
  makeChannel: (spec: ChannelSpec, all: readonly ChannelSpec[]) => Channel
}

export interface AssembledSong {
  /** Na ordem das faixas, com cada grupo no lugar do primeiro membro dele. */
  channels: Channel[]
  /** Só quando juntou: as originais, quem entrou em que grupo e a classe da saída. */
  familyAssembly?: FamilyAssembly
  /** As faixas que decodificaram. */
  decodedIds: ReadonlySet<string>
  /** A maior duração entre as faixas que decodificaram (s). */
  duration: number
  /** O tom detectado na faixa principal; ausente sem `keyOf` ou sem faixa Normal que decodificou. */
  detectedKey?: string | null
  /** A montagem parou na primeira faixa: a música é grande demais pro aparelho (`tooBig`); sem canais. */
  tooBig?: true
}

// Abaixo de um passo de 16 bits: o WAV de lados iguais dá igualdade exata; o MP3 e o AAC em "joint
// stereo" podem dar diferenças mínimas, e aí fica a média dos dois lados.
export const SAME_SIDES_TOLERANCE = 1 / 32768
// Amostras por pedaço antes de conferir se é hora de ceder a vez à tela.
const CHUNK = 1 << 14

/** Os ganhos da lei do StereoPannerNode (Web Audio): saída E = ll*E + rl*D, saída D = lr*E + rr*D. */
export function pannerGains(inputChannels: 1 | 2, pan: number): { ll: number; rl: number; lr: number; rr: number } {
  const p = Number.isFinite(pan) ? Math.min(1, Math.max(-1, pan)) : 0
  if (inputChannels === 1) {
    const t = ((p + 1) * Math.PI) / 4
    return { ll: Math.cos(t), rl: 0, lr: Math.sin(t), rr: 0 }
  }
  if (p <= 0) {
    const t = ((p + 1) * Math.PI) / 2
    return { ll: 1, rl: Math.cos(t), lr: 0, rr: Math.sin(t) }
  }
  const t = (p * Math.PI) / 2
  return { ll: Math.cos(t), rl: 0, lr: Math.sin(t), rr: 1 }
}

interface GroupSum { key: GroupKey; buffer: AudioBuffer }
type Slot = { group: GroupSum } | { alone: SavedChannel; buffer: AudioBuffer; upmix: boolean }

/** Monta a música: uma faixa por vez, somando por família quando `shouldGroup` diz que é preciso. */
export async function assembleSong(input: AssembleInput): Promise<AssembledSong> {
  const { ctx, tracks, panClass } = input
  const sides = panClass === 'fixo' ? 1 : 2
  const plan = planGroups(tracks.map((t) => groupMemberOf(t.saved)))
  const yieldNow = async () => {
    const pending = input.yieldSlice?.()
    if (pending) await pending
  }

  let grouping: boolean | null = null
  let keyPending = !!input.keyOf
  let detectedKey: string | null | undefined
  let duration = 0
  const decodedIds = new Set<string>()
  const summed = new Set<string>()
  const sums = new Map<GroupKey, GroupSum>()
  const slots: Slot[] = []

  // Lado fixo: a faixa inteira num lado só (mono como está, estéreo como E + D). Knob: a lei do pan dela.
  const addToGroup = async (sum: GroupSum, buffer: AudioBuffer, saved: SavedChannel) => {
    if (buffer.length > sum.buffer.length) {
      // Faixa maior que o grupo: só este grupo é refeito, no tamanho dela.
      const bigger = ctx.createBuffer(sides, buffer.length, sum.buffer.sampleRate)
      for (let c = 0; c < sides; c++) bigger.getChannelData(c).set(sum.buffer.getChannelData(c))
      sum.buffer = bigger
    }
    const gain = saved.muted ? 0 : saved.volume
    if (!(Number.isFinite(gain) && gain !== 0)) return
    const n = buffer.length
    const ins = buffer.numberOfChannels === 1 ? [buffer.getChannelData(0)] : [buffer.getChannelData(0), buffer.getChannelData(1)]
    if (sides === 1) {
      const out = sum.buffer.getChannelData(0)
      for (let start = 0; start < n; start += CHUNK) {
        const end = Math.min(n, start + CHUNK)
        if (ins.length === 1) {
          const x = ins[0]
          for (let i = start; i < end; i++) out[i] += gain * x[i]
        } else {
          const [l, r] = ins
          for (let i = start; i < end; i++) out[i] += gain * (l[i] + r[i])
        }
        await yieldNow()
      }
      return
    }
    const g = pannerGains(ins.length === 1 ? 1 : 2, saved.pan)
    const outL = sum.buffer.getChannelData(0)
    const outR = sum.buffer.getChannelData(1)
    const l = ins[0]
    const r = ins.length === 1 ? ins[0] : ins[1]
    const [ll, rl, lr, rr] = ins.length === 1 ? [g.ll, 0, g.lr, 0] : [g.ll, g.rl, g.lr, g.rr]
    for (let start = 0; start < n; start += CHUNK) {
      const end = Math.min(n, start + CHUNK)
      for (let i = start; i < end; i++) {
        outL[i] += gain * (ll * l[i] + rl * r[i])
        outR[i] += gain * (lr * l[i] + rr * r[i])
      }
      await yieldNow()
    }
  }

  // Faixa sozinha estéreo de lados iguais: 1 lado (a média), com o panner em 2 canais explícito.
  const asAlone = async (buffer: AudioBuffer): Promise<{ buffer: AudioBuffer; upmix: boolean }> => {
    if (buffer.numberOfChannels !== 2) return { buffer, upmix: false }
    const l = buffer.getChannelData(0)
    const r = buffer.getChannelData(1)
    const n = buffer.length
    for (let start = 0; start < n; start += CHUNK) {
      const end = Math.min(n, start + CHUNK)
      for (let i = start; i < end; i++) if (!(Math.abs(l[i] - r[i]) < SAME_SIDES_TOLERANCE)) return { buffer, upmix: false }
      await yieldNow()
    }
    const mono = ctx.createBuffer(1, n, buffer.sampleRate)
    const out = mono.getChannelData(0)
    for (let start = 0; start < n; start += CHUNK) {
      const end = Math.min(n, start + CHUNK)
      for (let i = start; i < end; i++) out[i] = (l[i] + r[i]) / 2
      await yieldNow()
    }
    return { buffer: mono, upmix: true }
  }

  for (let i = 0; i < tracks.length; i++) {
    const { saved, read } = tracks[i]
    let buffer: AudioBuffer | null = null
    // O tamanho do arquivo antes do decode (o decodeAudioData pode soltar o ArrayBuffer).
    let encodedBytes = 0
    try {
      const bytes = await read()
      encodedBytes = bytes?.byteLength ?? 0
      if (bytes) buffer = await ctx.decodeAudioData(bytes)
    } catch (e) {
      input.onTrackError?.(saved, e)
    }
    if (buffer) {
      const first: FirstTrack = { encodedBytes, sides: buffer.numberOfChannels }
      // A primeira faixa decide (T5): grande demais pro aparelho, nada mais é lido nem somado.
      if (grouping === null && input.tooBig?.(buffer.duration, first)) {
        input.onProgress?.(i + 1, tracks.length)
        return { channels: [], decodedIds: new Set([saved.id]), duration: buffer.duration, tooBig: true }
      }
      decodedIds.add(saved.id)
      duration = Math.max(duration, buffer.duration)
      if (grouping === null) grouping = input.shouldGroup(buffer.duration, first)
      if (keyPending && resolveChannelRole(saved) === 'normal') {
        keyPending = false
        detectedKey = input.keyOf!(buffer)
      }
      const key = grouping ? plan.groupOf[saved.id] : undefined
      const sum = key ? sums.get(key) : undefined
      // Só soma o que dá pra somar amostra a amostra: até 2 lados e a mesma taxa do grupo (o
      // decodeAudioData já sai na taxa do contexto; fora disso, a faixa fica sozinha).
      const summable = !!key && buffer.numberOfChannels <= 2 && (!sum || sum.buffer.sampleRate === buffer.sampleRate)
      if (key && summable) {
        let target = sum
        if (!target) {
          target = { key, buffer: ctx.createBuffer(sides, buffer.length, buffer.sampleRate) }
          sums.set(key, target)
          slots.push({ group: target })
        }
        await addToGroup(target, buffer, saved)
        summed.add(saved.id)
      } else {
        slots.push({ alone: saved, ...(await asAlone(buffer)) })
      }
      // A faixa decodificada sai de escopo aqui, antes da próxima.
      buffer = null
    }
    input.onProgress?.(i + 1, tracks.length)
  }

  // Quem é de qual grupo: os que somaram e, com keepFailed, os membros que não decodificaram.
  const groupOf: Record<string, string> = {}
  if (grouping) {
    for (const { saved } of tracks) {
      const key = plan.groupOf[saved.id]
      if (key && (summed.has(saved.id) || (input.keepFailed && !decodedIds.has(saved.id)))) groupOf[saved.id] = groupChannelId(input.songId, key)
    }
  }
  const familyAssembly: FamilyAssembly | undefined = Object.keys(groupOf).length > 0
    ? {
      originals: tracks.filter((t) => input.keepFailed || decodedIds.has(t.saved.id)).map((t) => ({ ...t.saved })),
      groupOf,
      panClass,
    }
    : undefined

  const specs: ChannelSpec[] = slots.map((slot) => {
    if ('group' in slot) {
      const { key, buffer } = slot.group
      const mix = input.familyMix?.[key]
      const label = GROUPS[key].label
      // O nome do grupo no plural (Violões, Guitarras, Teclados, Vozes) só nesta sessão: o grupo nunca
      // vai pro registro (savedChannelsOf). O papel é Normal explícito, pro detector antigo não
      // promover "Outros" a Click ou Guia por um pedaço do nome.
      return {
        id: groupChannelId(input.songId, key), name: label, customName: label, role: 'normal', buffer,
        volume: mix?.volume ?? 1, muted: mix?.muted ?? false, soloed: false, pan: mix?.pan ?? 0, bus: mix?.bus ?? '1/2', upmix: false,
      }
    }
    const s = slot.alone
    return {
      id: s.id, name: s.name, customName: s.customName, role: s.role, buffer: slot.buffer, srcId: s.srcId, srcIdx: s.srcIdx,
      volume: s.volume, muted: s.muted, soloed: s.soloed, pan: s.pan, bus: s.bus || '1/2', upmix: slot.upmix,
    }
  })
  const channels = specs.map((spec) => input.makeChannel(spec, specs))
  return { channels, familyAssembly, decodedIds, duration, ...(input.keyOf ? { detectedKey: detectedKey ?? null } : {}) }
}
