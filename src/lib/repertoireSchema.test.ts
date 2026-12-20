import { describe, expect, it } from 'vitest'
import {
  REPERTOIRE_SCHEMA_VERSION,
  inferChannelOrder,
  migrateManifestSong,
  migrateSavedSong,
  sanitizeFamilyMix,
  sanitizeSeparationLink,
  savedChannelsOf,
  toManifestSong,
  toSavedSong,
  type ChannelLike,
  type SavedChannel,
  type SavedSong,
  type SongLike,
} from './repertoireSchema'
import { CUSTOM_NAME_MAX, applyChannelMetaPatch } from './channelRoles'
import { resolveChannelRole, type ChannelIdentity } from './channelNames'
import { sanitizeTimeSignature } from './cloudBpm'
import { groupChannelId, isGroupChannelId, type GroupKey } from './familyGroups'
import { GENERATED_CLICK_NAME } from './generatedChannels'
import { keepManualMeter, sanitizeGrid, withMeter } from './songGrid'
import type { SongGrid } from './stageContracts'
import type { FamilyAssembly } from '../types'

const v1: SavedSong = {
  id: 's1', name: 'Ministério - Grande és Tu', bpm: 72, coverImage: 'data:image/png;base64,AAA', duration: 312.5,
  pitch: -2, originalKey: 'G', artist: 'Ministério',
  markers: [{ id: 'm1', time: 12.3, label: 'Refrão', color: '#FF6B35', lyrics: 'linha' }],
  lyrics: 'letra', lyricsSynced: '[00:12.30] linha', chords: 'G D Em',
  channels: [
    { id: 'a', name: 'CLICK 13', volume: 0.7, muted: false, soloed: false, pan: -1, bus: '1', srcId: 'cloud-1', srcIdx: 0 },
    { id: 'b', name: 'BASS_1', volume: 1.1, muted: true, soloed: false, pan: 1, bus: '2', srcId: 'cloud-1', srcIdx: 1 },
    { id: 'c', name: 'GTR SOLO_1', volume: 0.5, muted: false, soloed: true, pan: 0.3, bus: '1/2', srcId: 'cloud-1', srcIdx: 2 },
  ],
}

// Formato exato do manifest.json que a versão antiga grava no ZIP (exportPlaylist
// antes da Parte 1): sem channelOrder, sem srcId/srcIdx e sem os metadados da música.
const manifestAntigo: SavedSong = {
  id: v1.id, name: v1.name, coverImage: v1.coverImage, duration: v1.duration,
  channels: v1.channels.map(({ id, name, volume, muted, soloed, pan, bus }) => ({ id, name, volume, muted, soloed, pan, bus })),
}

describe('repertório v2', () => {
  it('ordem só é manual quando dá pra provar pelo srcIdx', () => {
    const ch = v1.channels
    expect(inferChannelOrder([ch[2], ch[0], ch[1]])).toBe('manual')
    expect(inferChannelOrder(ch)).toBe('auto')
    expect(inferChannelOrder(ch.map((c) => ({ ...c, srcIdx: undefined })))).toBe('auto')
    expect(inferChannelOrder([ch[1], { ...ch[0], srcIdx: undefined }])).toBe('auto')
  })
  it('migrateSavedSong respeita channelOrder que já veio no manifest e é idempotente', () => {
    const fromZip = { ...v1, channels: v1.channels.map((c) => ({ ...c, srcId: undefined, srcIdx: undefined })), channelOrder: 'manual' as const }
    expect(migrateSavedSong(fromZip).channelOrder).toBe('manual')
    const once = migrateSavedSong(v1)
    expect(migrateSavedSong(once)).toEqual(once)
  })
  it('ZIP da versão antiga (manifest sem channelOrder) volta em ordem manual e a restauração não desfaz', () => {
    const importado = migrateManifestSong(manifestAntigo)
    expect(importado).toEqual({ ...manifestAntigo, channelOrder: 'manual', schemaVersion: REPERTOIRE_SCHEMA_VERSION })
    expect(migrateManifestSong(importado)).toEqual(importado)
    expect(migrateSavedSong(importado)).toEqual(importado)
    // O mesmo registro salvo no aparelho, sem passar pelo import do ZIP, continua inferindo.
    expect(migrateSavedSong(manifestAntigo).channelOrder).toBe('auto')
  })
  it('manifest novo devolve a ordem exportada, manual ou automática', () => {
    for (const channelOrder of ['manual', 'auto'] as const) {
      const manifest = JSON.parse(JSON.stringify(toManifestSong({ ...v1, channelOrder } as unknown as SongLike)))
      expect(migrateSavedSong(migrateManifestSong(manifest)).channelOrder).toBe(channelOrder)
    }
  })
  it('toSavedSong salva sourceId, nome e papel do usuário e nunca leva áudio', () => {
    const song = { ...v1, sourceId: 'cloud-1', channelOrder: 'manual',
      channels: v1.channels.map((c, i) => ({ ...c, buffer: {}, gainNode: {}, pannerNode: {}, sourceNode: null,
        pitchShiftNode: null, file: {}, ...(i === 1 ? { customName: 'Baixo do Zé', role: 'guide' } : {}) })),
    } as unknown as SongLike
    const saved = toSavedSong(song)
    expect(saved).toMatchObject({ sourceId: 'cloud-1', channelOrder: 'manual', schemaVersion: REPERTOIRE_SCHEMA_VERSION })
    expect(saved.channels[1]).toMatchObject({ customName: 'Baixo do Zé', role: 'guide' })
    for (const ch of saved.channels) {
      expect(Object.keys(ch).every((k) => ['id', 'name', 'volume', 'muted', 'soloed', 'pan', 'bus', 'srcId', 'srcIdx', 'customName', 'role'].includes(k))).toBe(true)
    }
  })
  it('manifest do ZIP leva ordem, nome e papel', () => {
    const m = toManifestSong({ ...v1, channelOrder: 'manual', channels: v1.channels.map((c) => ({ ...c, role: 'normal' })) } as unknown as SongLike)
    expect(m.channelOrder).toBe('manual')
    expect(Object.keys(m).sort()).toEqual(['channelOrder', 'channels', 'coverImage', 'duration', 'id', 'name'])
    expect(m.channels[0]).toMatchObject({ id: 'a', name: 'CLICK 13', role: 'normal', bus: '1' })
    expect('srcIdx' in m.channels[0]).toBe(false)
  })
})

// Revisão final (N2): ZIP compartilhado entre igrejas (ou mexido à mão) não traz papel
// desconhecido nem nome maior que o do EDITAR CANAIS.
describe('ZIP importado: papel e nome validados', () => {
  const withMeta = (meta: object[]): SavedSong => ({
    ...manifestAntigo, channelOrder: 'manual', channels: manifestAntigo.channels.map((c, i) => ({ ...c, ...meta[i] })),
  })
  it('papel desconhecido é descartado e o canal fica no automático', () => {
    const [ch] = migrateManifestSong(withMeta([{ role: 'foo' }])).channels
    expect('role' in ch).toBe(false)
    expect(resolveChannelRole(ch)).toBe('click')
  })
  it('nome de 200 caracteres sai com no máximo 24, pela mesma regra do EDITAR CANAIS', () => {
    const [ch] = migrateManifestSong(withMeta([{ customName: 'A'.repeat(200) }])).channels
    expect(ch.customName?.length).toBeLessThanOrEqual(CUSTOM_NAME_MAX)
    expect(ch.customName).toBe(applyChannelMetaPatch<ChannelIdentity>({ id: 'a', name: 'x' }, { customName: 'A'.repeat(200) }).customName)
  })
  it('nome vazio ou que não é texto vira automático', () => {
    const channels = migrateManifestSong(withMeta([{ customName: '   ' }, { customName: 42 }])).channels
    expect(channels.slice(0, 2).map((c) => 'customName' in c)).toEqual([false, false])
  })
  it('valores válidos passam intactos e a migração continua idempotente', () => {
    const entry = withMeta([{ role: 'normal', customName: 'Click do Zé' }, { role: 'guide' }, { role: 'click', customName: 'Baixo do Zé' }])
    const importado = migrateManifestSong(entry)
    expect(importado.channels).toEqual(entry.channels)
    expect(migrateManifestSong(importado)).toEqual(importado)
    expect(migrateSavedSong(importado)).toEqual(importado)
  })
})

// Registro v2 real, como a v1.4.16 grava no IndexedDB (toSavedSong da Parte 1 passado pelo
// structured clone): toda chave presente, inclusive as que ficaram undefined.
const v2: SavedSong = {
  id: 's4', sourceId: 'cloud-1', name: v1.name, coverImage: v1.coverImage, duration: v1.duration,
  channels: [
    { id: 'vb', name: 'BASS_1', volume: 1.1, muted: false, soloed: false, pan: 1, bus: '2', srcId: 'cloud-1', srcIdx: 1, customName: 'Baixo do Zé', role: 'guide' },
    { id: 'va', name: 'CLICK 13', volume: 0.7, muted: false, soloed: false, pan: -1, bus: '1', srcId: 'cloud-1', srcIdx: 0, customName: undefined, role: undefined },
    { id: 'vc', name: 'GTR SOLO_1', volume: 0.5, muted: false, soloed: true, pan: 0.3, bus: '1/2', srcId: 'cloud-1', srcIdx: 2, customName: undefined, role: 'normal' },
  ],
  pitch: -2, originalKey: 'G', bpm: 72, artist: 'Ministério', markers: v1.markers,
  lyrics: 'letra', lyricsSynced: '[00:12.30] linha', chords: 'G D Em', channelOrder: 'manual', schemaVersion: 2,
}

// Grade lida no click (T2): 72,5 tempos por minuto, primeiro 1 em 0,42 s, compasso pelo acento.
const clickGrid: SongGrid = { bpm: 72.5, firstDownbeat: 0.42, signature: '4/4', countEvery: 1, source: 'click', meterSource: 'acento' }
// O IndexedDB grava uma cópia (structured clone), que guarda NaN e chaves undefined.
const noAparelho = <T>(x: T): T => structuredClone(x)

describe('repertório v3: grade e compasso da música', () => {
  it('migrateSavedSong preserva um registro v2 real inteiro e marca v3', () => {
    expect(REPERTOIRE_SCHEMA_VERSION).toBe(3)
    const migrado = migrateSavedSong(noAparelho(v2))
    expect(migrado).toStrictEqual({ ...v2, schemaVersion: 3 })
    expect(migrateSavedSong(migrado)).toStrictEqual(migrado)
    // O primeiro save depois de abrir (grade ainda não lida) grava v3 sem perder nada.
    expect(toSavedSong(migrado)).toEqual({ ...v2, schemaVersion: 3 })
    // A inferência de ordem é só da v1: um v2 sem channelOrder abre como na v1.4.16 (automático).
    const semOrdem = migrateSavedSong({ ...v2, channelOrder: undefined })
    expect(semOrdem.channelOrder).toBeUndefined()
  })

  it('grade com bpm NaN é descartada e o resto fica', () => {
    const esperado: SavedSong = { ...v2, schemaVersion: REPERTOIRE_SCHEMA_VERSION, timeSignature: '6/8' }
    const quebradas: unknown[] = [
      { ...clickGrid, bpm: NaN }, { ...clickGrid, firstDownbeat: NaN }, { ...clickGrid, bpm: 400 },
      { ...clickGrid, signature: '9/8' }, { ...clickGrid, meterSource: 'chute' }, null, 'grade', 42,
    ]
    for (const grid of quebradas) {
      const gravado = { ...esperado, grid } as SavedSong
      expect(migrateSavedSong(noAparelho(gravado))).toStrictEqual(esperado)
      // Na gravação também: grade quebrada nunca chega no aparelho.
      const salvo = toSavedSong(gravado)
      expect(salvo.grid).toBeUndefined()
      expect(salvo).toEqual(esperado)
    }
  })

  it('compasso manual sobrevive a toSavedSong e migrate', () => {
    // Compasso da nuvem 4/4; no EDITAR o usuário escolheu 6/8 contando de 3 em 3.
    const manual = withMeter(clickGrid, '6/8', 3)
    expect(manual.meterSource).toBe('manual')
    const viva = { ...migrateSavedSong(v1), grid: manual, timeSignature: '4/4' as const }
    const salvo = toSavedSong(viva)
    expect(salvo).toMatchObject({ grid: manual, timeSignature: '4/4', schemaVersion: REPERTOIRE_SCHEMA_VERSION })
    const reaberto = migrateSavedSong(noAparelho(salvo))
    expect(reaberto.grid).toStrictEqual(manual)
    expect(reaberto.timeSignature).toBe('4/4')
    expect(migrateSavedSong(reaberto)).toStrictEqual(reaberto)
    // "Ler o click de novo" depois de reabrir: BPM e fase da leitura nova, o compasso manual fica.
    // A leitura nova veio em 4/4 (semínima 73); no 6/8 manual a grade conta colcheias: 146.
    const relido = keepManualMeter({ ...clickGrid, bpm: 73, firstDownbeat: 0.4 }, reaberto.grid ?? null)
    expect(relido).toMatchObject({ bpm: 146, firstDownbeat: 0.4, signature: '6/8', countEvery: 3, meterSource: 'manual' })
  })

  it('registro v1 real da Parte 1 chega em v3 igual', () => {
    // Fixture da T5 da Parte 1 (o mesmo v1 do useAudioEngine.persistence.test.ts).
    const migrado = migrateSavedSong(noAparelho(v1))
    expect(migrado).toStrictEqual({ ...v1, channelOrder: 'auto', schemaVersion: 3 })
    expect(migrateSavedSong(migrado)).toStrictEqual(migrado)
    const ch = v1.channels
    expect(migrateSavedSong({ ...v1, channels: [ch[2], ch[0], ch[1]] }).channelOrder).toBe('manual')
  })

  // Ruling T2/T3: a leitura do click da T3 pode levar campos a mais (subdivision, downbeatSource);
  // o repertório guarda exatamente o que o sanitizeGrid aceita, com ou sem eles.
  it('grade com ou sem os campos da leitura do click fica como o sanitizeGrid devolve', () => {
    for (const grid of [clickGrid, { ...clickGrid, subdivision: 2, downbeatSource: 'assumed' }]) {
      const salvo = toSavedSong({ ...v1, grid: grid as SongGrid })
      expect(salvo.grid).toStrictEqual(sanitizeGrid(grid))
      expect(migrateSavedSong(noAparelho(salvo)).grid).toStrictEqual(sanitizeGrid(grid))
    }
  })

  it('compasso salvo desconhecido sai e o resto fica', () => {
    for (const timeSignature of ['9/8', '', 44, null]) {
      const gravado = { ...v2, schemaVersion: REPERTOIRE_SCHEMA_VERSION, grid: clickGrid, timeSignature } as unknown as SavedSong
      const migrado = migrateSavedSong(noAparelho(gravado))
      expect('timeSignature' in migrado).toBe(false)
      expect(migrado).toStrictEqual({ ...v2, schemaVersion: REPERTOIRE_SCHEMA_VERSION, grid: clickGrid })
      expect(toSavedSong(gravado).timeSignature).toBeUndefined()
    }
  })

  it('ZIP não leva a grade: o manifest sai sem ela e o import descarta a que vier', () => {
    const viva = { ...migrateSavedSong(v1), grid: clickGrid, timeSignature: '3/4' as const }
    expect(Object.keys(toManifestSong(viva)).sort()).toEqual(['channelOrder', 'channels', 'coverImage', 'duration', 'id', 'name'])
    // Manifest mexido à mão ou de outra versão: a grade é lida de novo do click depois do import.
    const importado = migrateManifestSong(noAparelho<SavedSong>({ ...manifestAntigo, grid: clickGrid, timeSignature: '3/4' }))
    expect('grid' in importado).toBe(false)
    expect(importado.timeSignature).toBe('3/4')
    expect(migrateSavedSong(importado)).toStrictEqual(importado)
    const estranho = migrateManifestSong({ ...manifestAntigo, timeSignature: '9/8' } as unknown as SavedSong)
    expect('timeSignature' in estranho).toBe(false)
  })
})

// Ruling T27-campo: o "1" que o click não provou (nem o acento nem as seções) fica marcado na
// música (`downbeatAssumed`), pro COMPASSO ASSUMIDO sobreviver a reabrir mesmo com o compasso
// escolhido no EDITAR (que troca o meterSource da grade pra 'manual'). Ausente = sem aviso.
describe('repertório v3: o 1 assumido da grade de click', () => {
  const manual = withMeter(clickGrid, '3/4', 1)

  it('vai e volta junto da grade de click (toSavedSong e migrateSavedSong)', () => {
    const salvo = toSavedSong({ ...v1, grid: manual, downbeatAssumed: true })
    expect(salvo.downbeatAssumed).toBe(true)
    const reaberto = migrateSavedSong(noAparelho(salvo))
    expect(reaberto.downbeatAssumed).toBe(true)
    expect(reaberto.grid).toStrictEqual(manual)
    expect(migrateSavedSong(reaberto)).toStrictEqual(reaberto)
  })

  it('sem grade de click, ou com valor estranho, sai do registro (sem chave)', () => {
    const semClick = migrateSavedSong(noAparelho({ ...v2, grid: { ...clickGrid, source: 'bpm' }, downbeatAssumed: true } as SavedSong))
    expect('downbeatAssumed' in semClick).toBe(false)
    expect(toSavedSong({ ...v1, downbeatAssumed: true }).downbeatAssumed).toBeUndefined()
    for (const estranho of [false, 'sim', 1, null]) {
      const gravado = { ...v2, grid: clickGrid, downbeatAssumed: estranho } as unknown as SavedSong
      expect('downbeatAssumed' in migrateSavedSong(noAparelho(gravado))).toBe(false)
      expect(toSavedSong(gravado).downbeatAssumed).toBeUndefined()
    }
    // Registro antigo, sem o campo: continua igual (sem aviso).
    expect(migrateSavedSong(noAparelho({ ...v2, grid: clickGrid }))).toStrictEqual({ ...v2, schemaVersion: REPERTOIRE_SCHEMA_VERSION, grid: clickGrid })
  })

  it('o ZIP não leva a grade nem o 1 assumido', () => {
    const importado = migrateManifestSong(noAparelho<SavedSong>({ ...manifestAntigo, grid: clickGrid, downbeatAssumed: true }))
    expect('downbeatAssumed' in importado).toBe(false)
    expect('downbeatAssumed' in toManifestSong({ ...migrateSavedSong(v1), grid: clickGrid, downbeatAssumed: true })).toBe(false)
  })
})

// Parte 3 (faixa D): a música do palco sabe de qual separação veio (a conta do Livre e a tela da
// Separação, pro NO REPERTÓRIO, usam). Vale só na conta: não vai pro .zip (P11).
describe('ligação com a separação', () => {
  const SONG = { id: 's9', name: 'Separada', duration: 120, channels: [], pitch: 0, originalKey: null } as unknown as SongLike

  it('a ligação com a separação vai e volta no repertório salvo e não vai pro .zip', () => {
    const saved = toSavedSong({ ...SONG, separation: { id: 'sep_1', createdAt: 1_700_000_000_000 } })
    expect(saved.separation).toEqual({ id: 'sep_1', createdAt: 1_700_000_000_000 })
    expect(migrateSavedSong(saved).separation).toEqual({ id: 'sep_1', createdAt: 1_700_000_000_000 })
    expect(toManifestSong({ ...SONG, separation: { id: 'sep_1', createdAt: 1 } })).not.toHaveProperty('separation')
    // Um manifest mexido à mão não traz a ligação pro aparelho.
    const fromZip = migrateManifestSong({ ...(saved as SavedSong), separation: { id: 'sep_1', createdAt: 1 } })
    expect(fromZip).not.toHaveProperty('separation')
    // Música comum: nenhuma chave nova.
    expect(toSavedSong(SONG).separation).toBeUndefined()
  })

  it('sanitizeSeparationLink descarta id vazio e data quebrada', () => {
    expect(sanitizeSeparationLink({ id: '', createdAt: 1 })).toBeUndefined()
    expect(sanitizeSeparationLink({ id: 'a', createdAt: NaN })).toBeUndefined()
    expect(sanitizeSeparationLink({ id: 'a', createdAt: '5' })).toBeUndefined()
    expect(sanitizeSeparationLink(null)).toBeUndefined()
    expect(sanitizeSeparationLink('sep')).toBeUndefined()
    expect(sanitizeSeparationLink({ id: 'a', createdAt: 5, extra: true })).toEqual({ id: 'a', createdAt: 5 })
  })

  it('registro salvo com a ligação estragada abre sem ela', () => {
    const bad = { ...toSavedSong(SONG), separation: { id: 7, createdAt: 'x' } } as unknown as SavedSong
    expect(migrateSavedSong(bad)).not.toHaveProperty('separation')
  })
})

// v1.4.27, item 8: a marca da música que ainda não terminou de abrir (o registro provisório do loadFiles).
describe('a marca de quem não terminou de abrir (v1.4.27, item 8)', () => {
  it('o registro do aparelho guarda a marca só como true; o save da música aberta nunca grava ela', () => {
    expect(migrateSavedSong({ ...v1, opening: true }).opening).toBe(true)
    expect('opening' in migrateSavedSong({ ...v1, opening: 'sim' as unknown as true })).toBe(false)
    expect('opening' in migrateSavedSong(v1)).toBe(false)
    const song = { ...v1, channels: v1.channels } as unknown as SongLike
    expect('opening' in toSavedSong(song)).toBe(false)
  })

  it('a marca nunca entra pelo ZIP', () => {
    expect('opening' in migrateManifestSong({ ...manifestAntigo, opening: true })).toBe(false)
  })
})

// Faixas juntas por família no celular e no iPad (T2 do plano de 2026-11-29): a gravação sai sempre
// das faixas originais, guardadas no campo de execução `familyAssembly`, e o grupo nunca vai pro
// registro nem pro .zip. A mistura dos grupos vai em `familyMix`, que o computador nunca escreve.
describe('gravação pelas faixas originais (juntar por família, T2)', () => {
  // Cópia congelada do toSavedSong e do toManifestSong de antes da T2 (061f010, v1.4.31): sem
  // `familyAssembly` a saída tem de ser esta, chave por chave e na mesma ordem.
  const hojeCanal = (ch: ChannelLike): SavedChannel => ({
    id: ch.id, name: ch.name, volume: ch.volume, muted: ch.muted, soloed: ch.soloed, pan: ch.pan, bus: ch.bus || '1/2',
    srcId: ch.srcId, srcIdx: ch.srcIdx, customName: ch.customName, role: ch.role,
  })
  const hojeSalvo = (song: SongLike): SavedSong => {
    const link = sanitizeSeparationLink(song.separation)
    return {
      id: song.id, sourceId: song.sourceId, name: song.name, coverImage: song.coverImage, duration: song.duration,
      channels: song.channels.map(hojeCanal),
      pitch: song.pitch || 0, originalKey: song.originalKey || null, bpm: song.bpm, artist: song.artist, markers: song.markers,
      lyrics: song.lyrics ?? null, lyricsSynced: song.lyricsSynced ?? null, chords: song.chords ?? null,
      channelOrder: song.channelOrder ?? 'auto',
      grid: sanitizeGrid(song.grid) ?? undefined,
      timeSignature: sanitizeTimeSignature(song.timeSignature) ?? undefined,
      downbeatAssumed: song.downbeatAssumed === true && sanitizeGrid(song.grid)?.source === 'click' ? true : undefined,
      clickRemoved: song.clickRemoved === true ? true : undefined,
      ...(link ? { separation: link } : {}),
      schemaVersion: REPERTOIRE_SCHEMA_VERSION,
    }
  }
  const hojeManifest = (song: SongLike) => ({
    id: song.id, name: song.name, coverImage: song.coverImage, duration: song.duration, channelOrder: song.channelOrder ?? 'auto',
    channels: song.channels.map((ch) => ({
      id: ch.id, name: ch.name, volume: ch.volume, muted: ch.muted, soloed: ch.soloed, pan: ch.pan, bus: ch.bus || '1/2',
      customName: ch.customName, role: ch.role,
    })),
  })
  // Canal vivo do palco: com áudio e nós, que nunca podem ir pro registro.
  const vivo = (ch: SavedChannel) => ({ ...ch, buffer: {}, gainNode: {}, pannerNode: {}, sourceNode: null, file: {} })
  const comoVivo = (s: SavedSong) => ({ ...s, channels: s.channels.map(vivo) }) as unknown as SongLike

  it('sem familyAssembly, o registro e o manifest saem iguais aos de hoje, com registros reais', () => {
    const reais: SongLike[] = [
      comoVivo(v1), comoVivo(v2), comoVivo(migrateSavedSong(v1)),
      comoVivo({ ...v1, channels: v1.channels.map((c) => ({ ...c, bus: '' as unknown as '1' })) }),
      { ...comoVivo(v2), grid: withMeter(clickGrid, '6/8', 3), timeSignature: '4/4', downbeatAssumed: true, clickRemoved: true },
      { ...comoVivo(v1), separation: { id: 'sep_1', createdAt: 1_700_000_000_000 }, sourceId: 'cloud-1' },
      { ...comoVivo(v1), channels: [], pitch: undefined, originalKey: undefined, lyrics: undefined },
    ]
    for (const song of reais) {
      expect(toSavedSong(song)).toStrictEqual(hojeSalvo(song))
      expect(JSON.stringify(toSavedSong(song))).toBe(JSON.stringify(hojeSalvo(song)))
      expect(toManifestSong(song)).toStrictEqual(hojeManifest(song))
      expect(JSON.stringify(toManifestSong(song))).toBe(JSON.stringify(hojeManifest(song)))
      expect(savedChannelsOf(song)).toStrictEqual(song.channels.map(hojeCanal))
      expect('familyMix' in toSavedSong(song)).toBe(false)
    }
  })

  // A música do jeito que a montagem da T3 vai deixar: Click, Guia e Baixo sozinhos (o Baixo é
  // família de uma faixa só), Bateria com a Percussão e as duas Guitarras juntas. As originais são o
  // registro como estava (toda chave presente, como o structured clone guarda).
  const SONG_ID = 'abp'
  const gid = (key: GroupKey) => groupChannelId(SONG_ID, key)
  const orig = (id: string, name: string, extra: Partial<SavedChannel> = {}): SavedChannel => ({
    id, name, volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2', srcId: 'cloud-abp', srcIdx: 0,
    customName: undefined, role: undefined, ...extra,
  })
  const originals: SavedChannel[] = [
    orig('k', 'Click', { srcIdx: 0, volume: 0.7, bus: '1' }),
    orig('gu', 'Guia', { srcIdx: 1, volume: 0.9, customName: 'Guia do Zé' }),
    orig('d1', 'Bateria', { srcIdx: 2, volume: 0.8, pan: -0.2 }),
    orig('d2', 'Percussao', { srcIdx: 3, muted: true, soloed: true }),
    orig('bx', 'Baixo', { srcIdx: 4, volume: 1.1 }),
    orig('g1', 'Guitarra 1', { srcIdx: 5, pan: 0.5, role: 'normal' }),
    orig('g2', 'Guitarra 2', { srcIdx: 6, volume: 0.4, customName: 'Solo' }),
  ]
  const registro: SavedSong = { ...v2, id: SONG_ID, channels: originals, channelOrder: 'auto', schemaVersion: REPERTOIRE_SCHEMA_VERSION }
  const grupo = (key: GroupKey, name: string, extra: Partial<SavedChannel> = {}) =>
    vivo({ id: gid(key), name, volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2', role: 'normal', ...extra })
  const assembly = (): FamilyAssembly => ({
    originals: structuredClone(originals),
    groupOf: { d1: gid('bateria'), d2: gid('bateria'), g1: gid('guitarras'), g2: gid('guitarras') },
    panClass: 'fixo',
  })
  const byId = (id: string) => originals.find((c) => c.id === id)!
  // Os canais do palco depois da montagem: as sozinhas com o estado salvo e um canal por grupo.
  const montada = (over: { channels?: SongLike['channels']; familyAssembly?: FamilyAssembly } = {}): SongLike => ({
    ...comoVivo(registro),
    channels: over.channels ?? [vivo(byId('k')), vivo(byId('gu')), grupo('bateria', 'Bateria'), vivo(byId('bx')), grupo('guitarras', 'Guitarras')],
    familyAssembly: over.familyAssembly ?? assembly(),
  })
  const semGrupo = (ids: readonly string[]) => expect(ids.some(isGroupChannelId)).toBe(false)

  it('com grupos e nada mexido, o registro sai com as originais como estavam e a mistura dos grupos à parte', () => {
    const salvo = toSavedSong(montada())
    expect(salvo.channels).toStrictEqual(originals)
    expect(salvo).toStrictEqual({ ...hojeSalvo(comoVivo(registro)), familyMix: { bateria: { volume: 1, muted: false }, guitarras: { volume: 1, muted: false } } })
    semGrupo(salvo.channels.map((c) => c.id))
    expect('familyAssembly' in salvo).toBe(false)
    // O manifest do .zip sai das mesmas originais, sem a mistura dos grupos.
    const manifest = toManifestSong(montada())
    expect(manifest).toStrictEqual(hojeManifest(comoVivo(registro)))
    semGrupo(manifest.channels.map((c) => c.id))
    expect(Object.keys(manifest).sort()).toEqual(['channelOrder', 'channels', 'coverImage', 'duration', 'id', 'name'])
    expect(savedChannelsOf(montada())).toStrictEqual(originals)
  })

  it('a faixa sozinha editada sai editada; o membro do grupo sai como estava, com o grupo mexido', () => {
    const k = { ...vivo(byId('k')), volume: 0.3, muted: true, pan: 0.4, customName: 'Click do Zé', role: 'click' as const }
    const song = montada({ channels: [k, vivo(byId('gu')), grupo('bateria', 'Bateria', { volume: 0.5, muted: true, soloed: true }), vivo(byId('bx')), grupo('guitarras', 'Guitarras', { pan: -0.6 })] })
    const salvo = toSavedSong(song)
    expect(salvo.channels.find((c) => c.id === 'k')).toStrictEqual({ ...byId('k'), volume: 0.3, muted: true, pan: 0.4, customName: 'Click do Zé', role: 'click' })
    for (const id of ['d1', 'd2', 'g1', 'g2']) expect(salvo.channels.find((c) => c.id === id)).toStrictEqual(byId(id))
    // O Solo do grupo não vai pra mistura (a faixa também não guarda o dela pela mistura do grupo).
    expect(salvo.familyMix).toStrictEqual({ bateria: { volume: 0.5, muted: true }, guitarras: { volume: 1, muted: false, pan: -0.6 } })
    expect(toManifestSong(song).channels.find((c) => c.id === 'k')).toMatchObject({ volume: 0.3, muted: true, pan: 0.4, customName: 'Click do Zé', role: 'click' })
  })

  it('o canal novo que não é grupo (o click gerado) entra no fim, e a faixa sozinha apagada sai', () => {
    const gerado = vivo({ id: 'gen-1', name: GENERATED_CLICK_NAME, volume: 1, muted: true, soloed: false, pan: 0, bus: '1/2', srcId: undefined, srcIdx: undefined, customName: undefined, role: undefined })
    // O Baixo sozinho saiu pela lixeira; o click gerado entrou (na ordem padrão, logo no começo).
    const song = montada({ channels: [vivo(byId('k')), gerado, vivo(byId('gu')), grupo('bateria', 'Bateria'), grupo('guitarras', 'Guitarras')] })
    const salvo = toSavedSong(song)
    expect(salvo.channels.map((c) => c.id)).toEqual(['k', 'gu', 'd1', 'd2', 'g1', 'g2', 'gen-1'])
    expect(salvo.channels.at(-1)).toStrictEqual({ id: 'gen-1', name: GENERATED_CLICK_NAME, volume: 1, muted: true, soloed: false, pan: 0, bus: '1/2', srcId: undefined, srcIdx: undefined, customName: undefined, role: undefined })
    expect(toManifestSong(song).channels.map((c) => c.id)).toEqual(['k', 'gu', 'd1', 'd2', 'g1', 'g2', 'gen-1'])
    expect(savedChannelsOf(song).map((c) => c.id)).toEqual(['k', 'gu', 'd1', 'd2', 'g1', 'g2', 'gen-1'])
  })

  it('nenhum id de grupo chega ao registro nem ao manifest, nem com o grupo sem membro ou fora do campo', () => {
    // Grupo a mais no palco sem ninguém apontando pra ele, e um id de grupo nas originais.
    const torto: FamilyAssembly = { ...assembly(), originals: [...structuredClone(originals), orig(gid('vozes'), 'Vozes')] }
    const song = montada({ familyAssembly: torto, channels: [...montada().channels, grupo('outros', 'Outros')] })
    for (const ids of [toSavedSong(song).channels.map((c) => c.id), toManifestSong(song).channels.map((c) => c.id), savedChannelsOf(song).map((c) => c.id)]) {
      semGrupo(ids)
      expect(ids).toEqual(['k', 'gu', 'd1', 'd2', 'bx', 'g1', 'g2'])
    }
    // Canal de grupo sem o campo de execução (nunca deveria existir): também não é gravado.
    const solto = { ...comoVivo(registro), channels: [vivo(byId('k')), grupo('bateria', 'Bateria')] } as SongLike
    expect(toSavedSong(solto).channels.map((c) => c.id)).toEqual(['k'])
    expect(toManifestSong(solto).channels.map((c) => c.id)).toEqual(['k'])
    expect('familyMix' in toSavedSong(solto)).toBe(false)
  })

  it('o familyMix sai só quando existe grupo no palco, e o ZIP nunca leva ele', () => {
    // Com o campo e sem grupo nenhum (tudo sozinho): sem a chave.
    const soSozinhas = montada({ channels: originals.map(vivo), familyAssembly: { originals: structuredClone(originals), groupOf: {}, panClass: 'knob' } })
    expect('familyMix' in toSavedSong(soSozinhas)).toBe(false)
    expect(toSavedSong(soSozinhas).channels).toStrictEqual(originals)
    // O pan do grupo só entra fora do centro.
    expect(toSavedSong(montada({ channels: [grupo('bateria', 'Bateria', { pan: 0.25 }), grupo('guitarras', 'Guitarras')] })).familyMix)
      .toStrictEqual({ bateria: { volume: 1, muted: false, pan: 0.25 }, guitarras: { volume: 1, muted: false } })
    expect('familyMix' in toManifestSong(montada())).toBe(false)
    const doZip = migrateManifestSong({ ...registro, familyMix: { bateria: { volume: 0.5, muted: false } } })
    expect('familyMix' in doZip).toBe(false)
  })

  it('ida e volta pela restauração: o registro com grupos abre com as originais e a montagem de novo dá o mesmo registro', () => {
    const salvo = toSavedSong(montada({ channels: [vivo(byId('k')), vivo(byId('gu')), grupo('bateria', 'Bateria', { volume: 0.6 }), vivo(byId('bx')), grupo('guitarras', 'Guitarras', { muted: true, pan: 0.3 })] }))
    const reaberto = migrateSavedSong(noAparelho(salvo))
    // Igual ao gravado (a migração só tira as chaves que o toSavedSong deixa vazias, como sempre).
    expect(reaberto).toEqual(salvo)
    expect(reaberto.familyMix).toStrictEqual({ bateria: { volume: 0.6, muted: false }, guitarras: { volume: 1, muted: true, pan: 0.3 } })
    expect(migrateSavedSong(reaberto)).toStrictEqual(reaberto)
    expect(reaberto.channels).toStrictEqual(originals)
    // Sem a montagem (o computador, ou a música que cabe): as originais, sem a mistura dos grupos.
    const semMontar = toSavedSong(comoVivo(reaberto))
    expect(semMontar.channels).toStrictEqual(originals)
    expect('familyMix' in semMontar).toBe(false)
    // Montando de novo com a mistura salva: o mesmo registro (ponto fixo).
    const mix = reaberto.familyMix!
    const remontada = montada({ channels: [
      vivo(byId('k')), vivo(byId('gu')), grupo('bateria', 'Bateria', { ...mix.bateria }), vivo(byId('bx')), grupo('guitarras', 'Guitarras', { ...mix.guitarras }),
    ] })
    expect(toSavedSong(remontada)).toEqual(reaberto)
    expect(migrateSavedSong(noAparelho(toSavedSong(remontada)))).toStrictEqual(reaberto)
  })

  it('a mistura dos grupos que vem do aparelho passa pela regra: chave e valor estranhos saem', () => {
    expect(sanitizeFamilyMix({ bateria: { volume: 0.5, muted: true, pan: -0.5 }, vozes: { volume: 0, muted: false } }))
      .toStrictEqual({ bateria: { volume: 0.5, muted: true, pan: -0.5 }, vozes: { volume: 0, muted: false } })
    expect(sanitizeFamilyMix({
      bateria: { volume: NaN, muted: false }, baixo: { volume: -1, muted: false }, violoes: { volume: 1, muted: 'sim' },
      guitarras: null, teclados: 'alto', click: { volume: 1, muted: false }, outros: { volume: 1, muted: false, pan: NaN, extra: 1 },
    })).toStrictEqual({ outros: { volume: 1, muted: false } })
    for (const ruim of [undefined, null, 'mix', 42, [], {}, { bateria: null }]) expect(sanitizeFamilyMix(ruim)).toBeUndefined()
    // No registro: a mistura estragada sai inteira, a boa fica, e o resto do registro não muda.
    expect('familyMix' in migrateSavedSong(noAparelho({ ...registro, familyMix: { click: { volume: 1, muted: false } } } as unknown as SavedSong))).toBe(false)
    expect(migrateSavedSong(noAparelho({ ...registro, familyMix: { bateria: { volume: 0.5, muted: false, pan: Infinity } } })))
      .toStrictEqual({ ...registro, familyMix: { bateria: { volume: 0.5, muted: false } } })
    expect(migrateSavedSong(noAparelho(registro))).toStrictEqual(registro)
  })

  // Ruling T2-M2 (T3): a saída do grupo na aba Buses fica lembrada, só quando não é a "1/2".
  it('a saída do grupo (bus) entra na mistura só quando é 1 ou 2, e passa pela regra na abertura', () => {
    const song = montada({ channels: [vivo(byId('k')), grupo('bateria', 'Bateria', { bus: '2' }), grupo('guitarras', 'Guitarras', { bus: '1/2' }), grupo('teclados', 'Teclados', { bus: '1', pan: -0.5 })] })
    const salvo = toSavedSong(song)
    expect(salvo.familyMix).toStrictEqual({ bateria: { volume: 1, muted: false, bus: '2' }, guitarras: { volume: 1, muted: false }, teclados: { volume: 1, muted: false, pan: -0.5, bus: '1' } })
    expect(migrateSavedSong(noAparelho(salvo)).familyMix).toStrictEqual(salvo.familyMix)
    expect(sanitizeFamilyMix({ bateria: { volume: 1, muted: false, bus: '1/2' }, baixo: { volume: 1, muted: false, bus: '3' }, vozes: { volume: 1, muted: false, bus: 2 } }))
      .toStrictEqual({ bateria: { volume: 1, muted: false }, baixo: { volume: 1, muted: false }, vozes: { volume: 1, muted: false } })
  })

  // Ruling T2-M1 (T3): o .zip nunca grava grupo; o canal que chega com id de grupo (manifest de fora
  // ou mexido à mão) fica, com um id novo, e o mapa diz de qual arquivo do ZIP vem o áudio dele.
  it('canal do ZIP com id de grupo ganha id novo e o mapa aponta o arquivo de áudio dele', () => {
    const renamed = new Map<string, string>()
    let n = 0
    const entry: SavedSong = { ...registro, channels: [orig('k', 'Click'), orig(gid('bateria'), 'Bateria'), orig('x:grupo:qualquer', 'Loop')] }
    const out = migrateManifestSong(entry, { newId: () => `novo-${++n}`, renamed })
    expect(out.channels.map((c) => c.id)).toEqual(['k', 'novo-1', 'novo-2'])
    expect([...renamed]).toEqual([['novo-1', gid('bateria')], ['novo-2', 'x:grupo:qualquer']])
    expect(out.channels[1]).toMatchObject({ name: 'Bateria', volume: 1, muted: false })
    semGrupo(out.channels.map((c) => c.id))
    // Idempotente: de novo, nada muda e nada é renomeado.
    const again = new Map<string, string>()
    expect(migrateManifestSong(out, { renamed: again })).toStrictEqual(out)
    expect(again.size).toBe(0)
    // Sem opções, o id novo é um uuid.
    const semOpts = migrateManifestSong(entry)
    semGrupo(semOpts.channels.map((c) => c.id))
    expect(new Set(semOpts.channels.map((c) => c.id)).size).toBe(3)
  })
})

// T5: a música guardada sem abrir no aparelho com pouca memória (sem canais na memória) sai do
// registro e do .zip com as faixas e a mistura dos grupos como estavam.
describe('música guardada sem abrir (held, T5)', () => {
  const saved: SavedSong = {
    id: 'big', name: 'Medley', duration: 7200, pitch: 0, originalKey: 'D', bpm: 72, schemaVersion: REPERTOIRE_SCHEMA_VERSION, channelOrder: 'manual',
    channels: [
      { id: 'a', name: 'Click', volume: 1, muted: false, soloed: false, pan: 0, bus: '1/2' },
      { id: 'b', name: 'Bateria', volume: 0.7, muted: true, soloed: false, pan: -0.2, bus: '1/2', customName: 'Batera' },
    ],
    familyMix: { bateria: { volume: 0.5, muted: false } },
  }
  const held = { id: 'big', name: 'Medley renomeado', duration: 7200, pitch: 0, originalKey: 'D', bpm: 72, channelOrder: 'manual' as const, channels: [], held: { reason: 'grande' as const, saved } }

  it('as faixas e a mistura do registro; o resto pelo estado de agora (o nome trocado vale)', () => {
    const out = toSavedSong(held)
    expect(out.channels).toEqual(saved.channels)
    expect(out.channels[0]).not.toBe(saved.channels[0])
    expect(out.familyMix).toEqual(saved.familyMix)
    expect(out.name).toBe('Medley renomeado')
    expect(savedChannelsOf(held)).toEqual(saved.channels)
    // O manifest do .zip leva as faixas, nunca a mistura dos grupos.
    const manifest = toManifestSong(held)
    expect(manifest.channels).toEqual(saved.channels)
    expect('familyMix' in manifest).toBe(false)
  })
})
