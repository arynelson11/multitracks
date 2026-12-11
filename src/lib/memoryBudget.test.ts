// A conta do peso da música na memória (T1 do perfil de pouca memória): Float32 decodificado, faixa
// por faixa e com as famílias juntas, pela classe da saída (lado fixo: grupo de 1 lado; knob: de 2),
// e os tetos provisórios por classe de aparelho. MB aqui é 1.000.000 de bytes, a conta do levantamento.
import { describe, expect, it } from 'vitest'
import { autoPanFor } from './channelRoles'
import { groupMemberOf, type GroupMember } from './familyGroups'
import { bytesFor, CEILING_MB, estimateSong, fits, generatedClickBytes, GROUP_SIDES, panClassFor, songFit } from './memoryBudget'
import { DEFAULT_OUTPUTS, effectivePan, planOutputs } from './outputPlan'
import type { OutputSettings } from './stageContracts'

// A mesma conta da montagem (groupMemberOf, T3).
const member = (id: string, name: string): GroupMember => groupMemberOf({ id, name })

// A Boa Parte (o iPad 9 do dono trava com ela): 17 faixas, 6:00.
const A_BOA_PARTE: GroupMember[] = [
  'Click', 'Guia', 'Bateria', 'Percussao', 'Baixo', 'Synth Bass', 'Violao 1', 'Violao 2', 'Violao 3',
  'Guitarra 1', 'Guitarra 2', 'Guitarra 3', 'Guitarra 4', 'Teclado 1', 'Teclado 2', 'Teclado 3', 'Piano',
].map((name, i) => member(`t${i}`, `${name}.wav`))

const SIDE_6MIN_48K = 360 * 48_000 * 4 // 69,12 MB por lado

describe('bytesFor', () => {
  it('amostras x lados x 4 bytes (Float32)', () => {
    expect(bytesFor(360, 48_000, 1)).toBe(69_120_000)
    expect(bytesFor(360, 48_000, 2)).toBe(138_240_000)
    expect(bytesFor(1, 44_100, 2)).toBe(352_800)
  })

  it('fração de amostra conta como uma amostra inteira', () => {
    expect(bytesFor(1.00001, 44_100, 1)).toBe(44_101 * 4)
  })

  it('duração, taxa ou lados zerados, negativos ou inválidos dão 0', () => {
    expect(bytesFor(0, 48_000, 2)).toBe(0)
    expect(bytesFor(360, 0, 2)).toBe(0)
    expect(bytesFor(360, 48_000, 0)).toBe(0)
    expect(bytesFor(-1, 48_000, 2)).toBe(0)
    expect(bytesFor(Number.NaN, 48_000, 2)).toBe(0)
    expect(bytesFor(Number.POSITIVE_INFINITY, 48_000, 2)).toBe(0)
  })
})

describe('GROUP_SIDES e CEILING_MB', () => {
  it('grupo de 1 lado no lado fixo e de 2 no knob', () => {
    expect(GROUP_SIDES).toEqual({ fixo: 1, knob: 2 })
  })

  it('tetos provisórios num lugar só: iPad 1100 MB, celular 700 MB', () => {
    expect(CEILING_MB).toEqual({ ipad: 1100, celular: 700 })
  })
})

describe('fits', () => {
  it('cabe até o teto da classe, inclusive', () => {
    expect(fits(1_100_000_000, 'ipad')).toBe(true)
    expect(fits(1_100_000_001, 'ipad')).toBe(false)
    expect(fits(700_000_000, 'celular')).toBe(true)
    expect(fits(700_000_001, 'celular')).toBe(false)
    expect(fits(0, 'celular')).toBe(true)
  })

  it('conta inválida nunca cabe', () => {
    expect(fits(Number.NaN, 'ipad')).toBe(false)
    expect(fits(Number.POSITIVE_INFINITY, 'ipad')).toBe(false)
  })
})

describe('estimateSong', () => {
  it('A Boa Parte: 2,35 GB faixa por faixa; juntando, 7 canais e cerca de 620 MB no lado fixo', () => {
    const est = estimateSong(A_BOA_PARTE, 360, 48_000)
    // 17 faixas x 2 lados.
    expect(est.perTrack).toBe(17 * 2 * SIDE_6MIN_48K)
    expect(est.perTrack).toBe(2_350_080_000)
    expect(est.groupedChannels).toBe(7)
    // 5 grupos de 1 lado mais Click e Guia com 2 lados cada (antes de saber se são mono): 9 lados.
    expect(est.grouped.fixo).toBe(9 * SIDE_6MIN_48K)
    expect(est.grouped.fixo).toBe(622_080_000)
    // 5 grupos de 2 lados mais Click e Guia: 14 lados.
    expect(est.grouped.knob).toBe(14 * SIDE_6MIN_48K)
    expect(est.grouped.knob).toBe(967_680_000)
  })

  it('A Boa Parte nos tetos: faixa por faixa não cabe em nenhum; juntando cabe no iPad nas duas saídas e no celular só no lado fixo', () => {
    const est = estimateSong(A_BOA_PARTE, 360, 48_000)
    expect(fits(est.perTrack, 'ipad')).toBe(false)
    expect(fits(est.perTrack, 'celular')).toBe(false)
    expect(fits(est.grouped.fixo, 'ipad')).toBe(true)
    expect(fits(est.grouped.knob, 'ipad')).toBe(true)
    expect(fits(est.grouped.fixo, 'celular')).toBe(true)
    expect(fits(est.grouped.knob, 'celular')).toBe(false)
  })

  it('sem família com duas faixas, juntar não muda nada: as faixas sozinhas contam 2 lados', () => {
    const est = estimateSong([member('c', 'Click.wav'), member('g', 'Guia.wav'), member('b', 'Bass.wav'), member('d', 'Drums.wav')], 300, 44_100)
    expect(est.groupedChannels).toBe(4)
    expect(est.perTrack).toBe(4 * bytesFor(300, 44_100, 2))
    expect(est.grouped).toEqual({ fixo: est.perTrack, knob: est.perTrack })
  })

  it('mistura de grupos e faixas sozinhas', () => {
    // Bateria (2) vira grupo; Baixo sozinho; Click sozinho.
    const est = estimateSong([member('c', 'Click.wav'), member('d1', 'Kick.wav'), member('d2', 'Snare.wav'), member('b', 'Bass.wav')], 200, 48_000)
    const side = bytesFor(200, 48_000, 1)
    expect(est.groupedChannels).toBe(3)
    expect(est.perTrack).toBe(4 * 2 * side)
    expect(est.grouped.fixo).toBe((1 + 2 + 2) * side)
    expect(est.grouped.knob).toBe((2 + 2 + 2) * side)
  })

  it('duração 0 (música nova, ainda sem duração no registro) dá 0: quem chama mede a primeira faixa', () => {
    expect(estimateSong(A_BOA_PARTE, 0, 48_000)).toEqual({ perTrack: 0, grouped: { fixo: 0, knob: 0 }, groupedChannels: 7 })
  })

  it('música sem faixa nenhuma', () => {
    expect(estimateSong([], 360, 48_000)).toEqual({ perTrack: 0, grouped: { fixo: 0, knob: 0 }, groupedChannels: 0 })
  })
})

describe('panClassFor (T3: a classe da saída da montagem)', () => {
  const outputs = (mode: OutputSettings['mode'], earOnSecond = false): OutputSettings => ({ mode, earOnSecond, multi: { ...DEFAULT_OUTPUTS.multi } })
  // O pan que o motor põe no panner de uma faixa da VS (channelPanFor em useAudioEngine.ts).
  const vsPan = (s: OutputSettings, channels: number, autoPan: boolean, knob: number) => {
    const plan = planOutputs(s, channels)
    return effectivePan(plan.mode === 'stereo' && autoPan ? autoPanFor({ id: 'b', name: 'Bass.wav' }, true).pan : knob, 'normal', plan)
  }

  it('lado fixo em "Click e Guia separados", no trocado e em "Tudo junto" com o pan automático', () => {
    expect(panClassFor(planOutputs(outputs('split2'), 2), false)).toBe('fixo')
    expect(panClassFor(planOutputs(outputs('split2', true), 2), true)).toBe('fixo')
    expect(panClassFor(planOutputs(outputs('stereo'), 2), true)).toBe('fixo')
    // "4 ou mais" numa placa de 2 canais cai em "Click e Guia separados".
    expect(panClassFor(planOutputs(outputs('multi'), 2), false)).toBe('fixo')
  })

  it('knob em "Tudo junto" sem o pan automático e na VS de "4 ou mais"', () => {
    expect(panClassFor(planOutputs(outputs('stereo'), 2), false)).toBe('knob')
    expect(panClassFor(planOutputs(outputs('multi'), 8), false)).toBe('knob')
    expect(panClassFor(planOutputs(outputs('multi'), 8), true)).toBe('knob')
  })

  it('bate com o pan efetivo do motor: no lado fixo a VS sai em ±1 com qualquer knob; no knob, o knob vale', () => {
    const cases: [OutputSettings, number, boolean][] = []
    for (const mode of ['stereo', 'split2', 'multi'] as const) {
      for (const earOnSecond of [false, true]) for (const channels of [1, 2, 3, 8]) for (const autoPan of [false, true]) cases.push([outputs(mode, earOnSecond), channels, autoPan])
    }
    for (const [s, channels, autoPan] of cases) {
      const cls = panClassFor(planOutputs(s, channels), autoPan)
      const pans = [-1, -0.4, 0, 0.7, 1].map((knob) => vsPan(s, channels, autoPan, knob))
      const tag = `${s.mode} ${s.earOnSecond ? 'trocado' : ''} ${channels} canais, pan automático ${autoPan}`
      if (cls === 'fixo') {
        expect(new Set(pans).size, tag).toBe(1)
        expect(Math.abs(pans[0]), tag).toBe(1)
      } else {
        expect(pans, tag).toEqual([-1, -0.4, 0, 0.7, 1])
      }
    }
  })
})

describe('generatedClickBytes (T4: o click gerado no perfil, antes de copiar)', () => {
  const S = 360 * 48000
  it('canais da música, cópias do plano em 1 lado e o click mono do tamanho da música', () => {
    // A Boa Parte montada no lado fixo: Click e Guia de lados iguais (1 lado), 5 grupos de 1 lado.
    const song = Array.from({ length: 7 }, () => ({ length: S, numberOfChannels: 1 }))
    // O plano lê a Bateria, o Baixo e até 2 de harmonia; cada cópia vai com 1 lado, mesmo de faixa estéreo.
    const plan = [{ length: S, numberOfChannels: 1 }, { length: S, numberOfChannels: 1 }, { length: S, numberOfChannels: 2 }, { length: S, numberOfChannels: 1 }]
    const bytes = generatedClickBytes(song, plan, 360, 48000)
    expect(bytes).toBe(7 * S * 4 + 4 * S * 4 + S * 4)
    // 829 MB: cabe no iPad (1100), não no celular (700).
    expect(bytes).toBe(829_440_000)
    expect(fits(bytes, 'ipad')).toBe(true)
    expect(fits(bytes, 'celular')).toBe(false)
  })

  it('faixa estéreo da música conta os 2 lados; sem plano e sem duração, só a música', () => {
    expect(generatedClickBytes([{ length: 100, numberOfChannels: 2 }], [], 0, 48000)).toBe(800)
    expect(generatedClickBytes([], [], 1, 48000)).toBe(48000 * 4)
  })
})

describe('songFit (T5: faixa por faixa, juntando ou grande demais, com o pico da montagem)', () => {
  // O arquivo WAV de 16 bits estéreo de 6:00 tem a metade do decodificado de 2 lados: 69,12 MB.
  const WAV = SIDE_6MIN_48K
  it('A Boa Parte: no iPad junta no lado fixo e é grande demais no knob; no celular, grande demais', () => {
    // Lado fixo: 622 MB montada + 138 MB da faixa solta + 69 MB do arquivo = 829 MB.
    expect(songFit(A_BOA_PARTE, 360, 48_000, 'fixo', 'ipad', WAV)).toBe('juntar')
    // Knob: 968 + 207 = 1175 MB, acima dos 1100 do iPad (teto provisório até a Fase 0).
    expect(songFit(A_BOA_PARTE, 360, 48_000, 'knob', 'ipad', WAV)).toBe('grande')
    expect(songFit(A_BOA_PARTE, 360, 48_000, 'fixo', 'celular', WAV)).toBe('grande')
  })

  it('a música pequena abre faixa por faixa; o pico entra na conta de juntar', () => {
    expect(songFit(A_BOA_PARTE, 20, 48_000, 'fixo', 'celular', 1000)).toBe('faixas')
    // 1:40: faixa por faixa 652,8 MB, abaixo dos 700 do celular; com o pico (38,4 MB da faixa solta e
    // 19,2 MB do arquivo) passa deles e junta.
    const side = 100 * 48_000 * 4
    expect(estimateSong(A_BOA_PARTE, 100, 48_000).perTrack).toBe(17 * 2 * side)
    expect(fits(17 * 2 * side, 'celular')).toBe(true)
    expect(songFit(A_BOA_PARTE, 100, 48_000, 'fixo', 'celular', side)).toBe('juntar')
  })

  it('sem duração (música nova antes da 1ª faixa) só conta o arquivo; arquivo inválido não soma', () => {
    expect(songFit(A_BOA_PARTE, 0, 48_000, 'fixo', 'celular', 1000)).toBe('faixas')
    expect(songFit(A_BOA_PARTE, 360, 48_000, 'fixo', 'ipad', Number.NaN)).toBe('juntar')
  })
})
