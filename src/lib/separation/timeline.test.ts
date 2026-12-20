// As contas da linha do tempo da tela da Separação (plano de 2026-12-20, passo 1): posição em compasso
// e tempo, colar no tempo, zoom, marcas da régua, virar a tela atrás da agulha, ciclo e seções.
import { describe, expect, it } from 'vitest'
import {
  autoLaneHeight, barBeatAt, barSeconds, barStart, beatSeconds, clockText, cycleFromDrag, followScroll, isSectionCue, laneHeightFromZoom,
  laneZoomOf, MAX_PX_PER_SECOND, moveCue, moveCycle, moveSectionStart, positionText, pxPerSecond, resizeCycle, rulerMarks, scrollForAnchor,
  sectionAt, sectionSpans, snapToBar, snapToBeat, stepBar, timelineGrid, timelineWidth, zoomOfPxPerSecond, type TimelineGrid,
} from './timeline'

// A música do protótipo: 68 BPM em 4/4, o primeiro "1" cheio em 1,2854 s.
const DUR = 59.6
const grid = (over: Partial<Parameters<typeof timelineGrid>[0]> = {}) => timelineGrid({ bpm: 68, beatsPerBar: 4, firstBeat: 0.4030, downbeat: 1, shift: 0, ...over })
const G = grid()
const cue = (time: number, label: string, file = `Song Sections/Portugese - ${label}.wav`) => ({ id: `${label}-${time}`, time, label, file })

describe('timelineGrid: o primeiro "1" cheio', () => {
  it('sai do primeiro tempo mais o "1" do compasso, sempre dentro do primeiro compasso', () => {
    expect(G.firstBar).toBeCloseTo(0.4030 + 60 / 68, 6)
    expect(G.firstBar).toBeLessThan(barSeconds(G))
    // O "1" no 4º tempo, e o primeiro tempo quase um tempo inteiro depois do zero.
    const late = grid({ firstBeat: 0.8, downbeat: 3 })
    expect(late.firstBar).toBeCloseTo(0.8 + 3 * beatSeconds(late), 6)
  })

  it('mover o "1" anda um tempo e dá a volta no compasso', () => {
    const beat = beatSeconds(G)
    expect(grid({ shift: 1 }).firstBar).toBeCloseTo(G.firstBar + beat, 6)
    expect(grid({ shift: 4 }).firstBar).toBeCloseTo(G.firstBar, 6)
    expect(grid({ shift: -4 }).firstBar).toBeCloseTo(G.firstBar, 6)
    // Uma volta negativa cai no fim do compasso, nunca antes de zero.
    expect(grid({ shift: -2 }).firstBar).toBeCloseTo(G.firstBar - 2 * beat + barSeconds(G), 6)
  })

  it('conta quebrada perto da volta vira zero, não um compasso inteiro', () => {
    const g = timelineGrid({ bpm: 120, beatsPerBar: 4, firstBeat: -1e-12, downbeat: 0, shift: 0 })
    expect(g.firstBar).toBe(0)
  })

  it('6/8 conta 6 tempos por compasso, cada um do tamanho do BPM (como o click do Separador)', () => {
    const g = grid({ beatsPerBar: 6, firstBeat: 0.1, downbeat: 0 })
    expect(barSeconds(g)).toBeCloseTo(6 * (60 / 68), 6)
    expect(barBeatAt(g.firstBar + 5 * beatSeconds(g) + 0.01, g)).toEqual({ bar: 1, beat: 6 })
  })
})

describe('barBeatAt: a posição em compasso e tempo', () => {
  it('o compasso 2 começa no primeiro "1" cheio e a entrada é o 1', () => {
    expect(barBeatAt(0, G)).toEqual({ bar: 1, beat: 3 })
    expect(barBeatAt(G.firstBar, G)).toEqual({ bar: 2, beat: 1 })
    expect(barBeatAt(G.firstBar - 0.01, G)).toEqual({ bar: 1, beat: 4 })
    expect(barBeatAt(G.firstBar + barSeconds(G), G)).toEqual({ bar: 3, beat: 1 })
    expect(barBeatAt(G.firstBar + barSeconds(G) + 2.5 * beatSeconds(G), G)).toEqual({ bar: 3, beat: 3 })
  })

  it('música que já começa no "1" (ou quase) não tem entrada: abre no compasso 1', () => {
    const zero = timelineGrid({ bpm: 120, beatsPerBar: 4, firstBeat: 0, downbeat: 0, shift: 0 })
    expect(barBeatAt(0, zero)).toEqual({ bar: 1, beat: 1 })
    expect(barBeatAt(2, zero)).toEqual({ bar: 2, beat: 1 })
    // 40 ms de silêncio antes do "1" não é um compasso de entrada.
    const quase = timelineGrid({ bpm: 120, beatsPerBar: 4, firstBeat: 0.04, downbeat: 0, shift: 0 })
    expect(barBeatAt(0, quase)).toEqual({ bar: 1, beat: 1 })
    expect(barBeatAt(0.05, quase)).toEqual({ bar: 1, beat: 1 })
    expect(barBeatAt(2.05, quase)).toEqual({ bar: 2, beat: 1 })
  })

  it('o arredondamento do relógio não mostra o tempo de antes em cima da linha', () => {
    for (let bar = 2; bar < 18; bar++) {
      const t = barStart(bar, G)
      expect(barBeatAt(t, G)).toEqual({ bar, beat: 1 })
      expect(barBeatAt(t - 1e-6, G)).toEqual({ bar, beat: 1 })
    }
  })

  it('barStart é a volta do barBeatAt, presa no começo da música', () => {
    expect(barStart(2, G)).toBeCloseTo(G.firstBar, 6)
    expect(barStart(3, G)).toBeCloseTo(G.firstBar + barSeconds(G), 6)
    expect(barStart(1, G)).toBe(0)
  })

  it('positionText: compasso e tempo com a grade; traço sem ela', () => {
    expect(positionText(barStart(3, G), G)).toBe('3.1')
    expect(positionText(12, null)).toBe('–')
  })
})

describe('snapToBeat: colar no tempo', () => {
  it('gruda no tempo mais perto e fica dentro da música', () => {
    const t = barStart(5, G) + 2 * beatSeconds(G)
    expect(snapToBeat(t + 0.2, G, DUR)).toBeCloseTo(t, 6)
    expect(snapToBeat(t - 0.2, G, DUR)).toBeCloseTo(t, 6)
    expect(snapToBeat(-3, G, DUR)).toBe(0)
    expect(snapToBeat(DUR + 5, G, DUR)).toBe(DUR)
  })

  it('sem grade não gruda em nada, só fica dentro da música', () => {
    expect(snapToBeat(12.345, null, DUR)).toBe(12.345)
    expect(snapToBeat(-1, null, DUR)).toBe(0)
  })
})

describe('snapToBar: a seção que a análise achou começa num compasso', () => {
  it('vai pro "1" mais perto, mesmo a meio compasso dele', () => {
    const bar = barSeconds(G)
    const one = barStart(5, G)
    expect(snapToBar(one + 0.45 * bar, G, DUR)).toBeCloseTo(one, 6)
    expect(snapToBar(one - 0.45 * bar, G, DUR)).toBeCloseTo(one, 6)
    expect(snapToBar(one + 0.55 * bar, G, DUR)).toBeCloseTo(barStart(6, G), 6)
  })

  it('o zero da música não mexe, e ninguém passa do último "1" antes do fim', () => {
    expect(snapToBar(0, G, DUR)).toBe(0)
    expect(snapToBar(0.1, G, DUR)).toBeCloseTo(G.firstBar, 6)
    const last = snapToBar(DUR - 0.01, G, DUR)
    expect(last).toBeLessThan(DUR)
    expect(barBeatAt(last, G).beat).toBe(1)
    expect(DUR - last).toBeLessThanOrEqual(barSeconds(G))
    // Compasso maior que a música: fica no começo.
    expect(snapToBar(4, { bpm: 60, beatsPerBar: 12, firstBar: 6 }, 5)).toBe(0)
  })

  it('sem grade fica onde está', () => {
    expect(snapToBar(12.345, null, DUR)).toBe(12.345)
    expect(snapToBar(-1, null, DUR)).toBe(0)
  })
})

describe('stepBar: as setas', () => {
  it('pra direita vai pro próximo "1"; pra esquerda, pro começo deste (ou do anterior, em cima da linha)', () => {
    const meio = barStart(5, G) + 1
    expect(stepBar(meio, 1, G, DUR)).toBeCloseTo(barStart(6, G), 6)
    expect(stepBar(meio, -1, G, DUR)).toBeCloseTo(barStart(5, G), 6)
    expect(stepBar(barStart(5, G) + 0.1, -1, G, DUR)).toBeCloseTo(barStart(4, G), 6)
    expect(stepBar(0.2, -1, G, DUR)).toBe(0)
    expect(stepBar(DUR - 0.1, 1, G, DUR)).toBe(DUR)
  })

  it('sem grade anda 5 segundos', () => {
    expect(stepBar(12, 1, null, DUR)).toBe(17)
    expect(stepBar(3, -1, null, DUR)).toBe(0)
  })
})

describe('zoom', () => {
  it('0 mostra a música inteira e 1 chega no teto de 170 px por segundo', () => {
    const w = 1164
    const min = pxPerSecond(0, w, DUR)
    expect(DUR * min).toBeLessThanOrEqual(w)
    expect(DUR * min).toBeGreaterThan(w - 30)
    expect(pxPerSecond(1, w, DUR)).toBeCloseTo(MAX_PX_PER_SECOND, 6)
    expect(MAX_PX_PER_SECOND).toBe(170)
    // Música de 10 minutos num celular: continua inteira na tela.
    expect(600 * pxPerSecond(0, 280, 600)).toBeLessThanOrEqual(280)
  })

  it('anda por igual no meio (cada passo multiplica) e a volta bate', () => {
    const at = (z: number) => pxPerSecond(z, 1000, DUR)
    expect(at(0.5) / at(0.25)).toBeCloseTo(at(0.75) / at(0.5), 6)
    for (const z of [0, 0.2, 0.42, 0.9, 1]) expect(zoomOfPxPerSecond(at(z), 1000, DUR)).toBeCloseTo(z, 6)
  })

  it('áudio curtinho numa tela larga: o zoom nunca encolhe abaixo de caber', () => {
    expect(pxPerSecond(0, 1200, 3)).toBeCloseTo((1200 - 18) / 3, 6)
    expect(pxPerSecond(1, 1200, 3)).toBeGreaterThanOrEqual(pxPerSecond(0, 1200, 3))
    expect(zoomOfPxPerSecond(pxPerSecond(1, 1200, 3), 1200, 3)).toBe(0)
  })

  it('sem duração ou sem largura ainda dá um número usável', () => {
    expect(pxPerSecond(0, 0, 0)).toBeGreaterThan(0)
    expect(Number.isFinite(pxPerSecond(0.5, 800, 0))).toBe(true)
  })

  it('a linha do tempo tem pelo menos a largura da tela', () => {
    expect(timelineWidth(1000, DUR, 5)).toBe(1000)
    expect(timelineWidth(1000, DUR, 100)).toBe(DUR * 100 + 18)
  })

  it('o zoom segura o ponto: o tempo t continua no pixel x', () => {
    const t = 30
    const x = 400
    expect(t * 50 - scrollForAnchor(t, x, 50, 1000)).toBeCloseTo(x, 6)
    // Perto do começo não há o que rolar.
    expect(scrollForAnchor(1, 900, 50, 1000)).toBe(0)
  })
})

describe('altura das faixas', () => {
  it('no automático as faixas dividem a altura, com piso e teto', () => {
    expect(autoLaneHeight(680, 6, 76)).toBe(113)
    expect(autoLaneHeight(500, 8, 76)).toBe(76)
    expect(autoLaneHeight(900, 4, 76)).toBe(150)
    expect(autoLaneHeight(500, 0, 76)).toBe(150)
  })

  it('na mão vai do piso a 230 px e a volta bate', () => {
    expect(laneHeightFromZoom(0, 76)).toBe(76)
    expect(laneHeightFromZoom(1, 76)).toBe(230)
    expect(laneZoomOf(laneHeightFromZoom(0.4, 76), 76)).toBeCloseTo(0.4, 2)
  })
})

describe('followScroll: a tela vira atrás da agulha', () => {
  it('só vira quando a agulha passa de 92% da tela ou saiu dela', () => {
    expect(followScroll(500, 0, 1000)).toBeNull()
    expect(followScroll(919, 0, 1000)).toBeNull()
    expect(followScroll(921, 0, 1000)).toBe(921 - 60)
    // Voltou pro começo do ciclo, antes do que está à vista.
    expect(followScroll(300, 2000, 1000)).toBe(240)
    expect(followScroll(20, 2000, 1000)).toBe(0)
  })
})

describe('rulerMarks: as marcas da régua', () => {
  const marks = (pps: number, from = 0, to = 1200, g: TimelineGrid | null = G) => rulerMarks({ grid: g, pps, from, to, duration: DUR })
  const labels = (m: ReturnType<typeof rulerMarks>) => m.filter((x) => x.label !== undefined).map((x) => x.label)

  it('com a música inteira na tela, um número por compasso e os tempos no meio', () => {
    const m = marks(19)
    expect(labels(m).slice(0, 5)).toEqual(['2', '3', '4', '5', '6'])
    const first = m.find((x) => x.label === '2')!
    expect(first.x).toBeCloseTo(G.firstBar * 19, 4)
    expect(m.some((x) => x.kind === 'tempo')).toBe(true)
    // Largo só de números: o relógio ao lado aparece quando há espaço.
    expect(first.clock).toBeUndefined()
  })

  it('apertado, pula compassos de dois em dois (1, 3, 5...) e some com os tempos', () => {
    const m = marks(7)
    expect(labels(m).slice(0, 4)).toEqual(['3', '5', '7', '9'])
    expect(m.some((x) => x.kind === 'fraco')).toBe(true)
    expect(m.some((x) => x.kind === 'tempo')).toBe(false)
  })

  it('de perto, o tempo do relógio aparece ao lado do número', () => {
    const m = marks(120, 120 * 18, 120 * 30)
    const seven = m.find((x) => x.label === '7')!
    expect(seven.clock).toBe(clockText(barStart(7, G), false))
  })

  it('só devolve o que cai na janela pedida', () => {
    for (const x of marks(60, 600, 900)) {
      expect(x.x).toBeGreaterThanOrEqual(600 - 4 * 60)
      expect(x.x).toBeLessThanOrEqual(900)
    }
  })

  it('música que começa no "1": a régua começa no 1', () => {
    const zero = timelineGrid({ bpm: 120, beatsPerBar: 4, firstBeat: 0, downbeat: 0, shift: 0 })
    expect(labels(marks(40, 0, 600, zero)).slice(0, 3)).toEqual(['1', '2', '3'])
  })

  it('sem grade, a régua conta o tempo: 0:10, 0:20', () => {
    const m = marks(8, 0, 480, null)
    expect(labels(m)).toEqual(['0:00', '0:10', '0:20', '0:30', '0:40', '0:50'])
    expect(m.every((x) => x.clock === undefined)).toBe(true)
    // De perto, de segundo em segundo; de longe, de minuto em minuto.
    expect(labels(marks(120, 0, 360, null)).slice(0, 3)).toEqual(['0:00', '0:01', '0:02'])
    expect(labels(rulerMarks({ grid: null, pps: 1, from: 0, to: 300, duration: 300 }))).toContain('1:00')
  })

  it('nada depois do fim da música nem conta infinita com BPM estragado', () => {
    for (const x of marks(19, 0, 5000)) expect(x.x).toBeLessThanOrEqual(DUR * 19 + 1)
    expect(rulerMarks({ grid: { bpm: Number.NaN, beatsPerBar: 4, firstBar: 0 }, pps: 19, from: 0, to: 1000, duration: DUR })).toEqual([])
    expect(rulerMarks({ grid: G, pps: 0, from: 0, to: 1000, duration: DUR })).toEqual([])
  })
})

describe('ciclo', () => {
  const beat = beatSeconds(G)

  it('desenhar na régua cola nos tempos, nos dois sentidos, com pelo menos um tempo', () => {
    const a = barStart(5, G)
    const b = barStart(9, G)
    expect(cycleFromDrag(a + 0.1, b - 0.1, G, DUR)).toEqual({ start: expect.closeTo(a, 6), end: expect.closeTo(b, 6) })
    expect(cycleFromDrag(b, a, G, DUR)).toEqual({ start: expect.closeTo(a, 6), end: expect.closeTo(b, 6) })
    const curto = cycleFromDrag(a, a + 0.05, G, DUR)
    expect(curto.end - curto.start).toBeCloseTo(beat, 6)
  })

  it('colado no fim da música o trecho mínimo cabe dentro dela', () => {
    const c = cycleFromDrag(DUR, DUR, G, DUR)
    expect(c.end).toBeLessThanOrEqual(DUR)
    expect(c.end - c.start).toBeGreaterThan(0.2)
  })

  it('as pontas não se cruzam', () => {
    const c = { start: barStart(5, G), end: barStart(9, G) }
    expect(resizeCycle(c, 'start', barStart(20, G), G, DUR).start).toBeCloseTo(c.end - beat, 6)
    expect(resizeCycle(c, 'end', 0, G, DUR).end).toBeCloseTo(c.start + beat, 6)
    expect(resizeCycle(c, 'end', DUR + 9, G, DUR).end).toBe(DUR)
  })

  it('levar o trecho mantém o tamanho e não sai da música', () => {
    const c = { start: barStart(5, G), end: barStart(9, G) }
    const m = moveCycle(c, 2 * barSeconds(G) + 0.1, G, DUR)
    expect(m.start).toBeCloseTo(barStart(7, G), 6)
    expect(m.end - m.start).toBeCloseTo(c.end - c.start, 6)
    expect(moveCycle(c, 999, G, DUR).end).toBeCloseTo(DUR, 6)
    expect(moveCycle(c, -999, G, DUR).start).toBe(0)
  })

  it('sem grade o trecho fica onde a pessoa soltou, com meio segundo no mínimo', () => {
    expect(cycleFromDrag(10.2, 14.7, null, DUR)).toEqual({ start: 10.2, end: 14.7 })
    expect(cycleFromDrag(10, 10.1, null, DUR)).toEqual({ start: 10, end: 10.5 })
  })
})

describe('seções a partir das marcações', () => {
  const cues = [cue(30, 'Refrão 1'), cue(0, 'Verso 1'), cue(10, 'All In', 'Dynamic Cues/Portugese - All In.wav'), cue(15, 'Pré-Refrão'), cue(14, '4')]

  it('só marcação de seção vira trecho: número e dinâmica ficam de fora', () => {
    expect(cues.filter(isSectionCue).map((c) => c.label)).toEqual(['Refrão 1', 'Verso 1', 'Pré-Refrão'])
  })

  it('cada trecho vai até o começo do próximo, e o último até o fim', () => {
    const s = sectionSpans(cues, DUR)
    expect(s.map((x) => [x.label, x.start, x.end])).toEqual([['Verso 1', 0, 15], ['Pré-Refrão', 15, 30], ['Refrão 1', 30, DUR]])
    expect(sectionAt(s, 20)?.label).toBe('Pré-Refrão')
    expect(sectionAt(s, 30)?.label).toBe('Refrão 1')
    expect(sectionAt(sectionSpans([cue(5, 'Verso 1')], DUR), 2)).toBeNull()
  })

  it('marcação depois do fim da música não vira trecho', () => {
    expect(sectionSpans([cue(0, 'Intro'), cue(80, 'Final')], DUR).map((s) => s.label)).toEqual(['Intro'])
  })

  it('arrastar o começo gruda no tempo e não passa das vizinhas', () => {
    const s = sectionSpans(cues, DUR)
    const beat = beatSeconds(G)
    expect(moveSectionStart(s, s[1].id, 20.1, G, DUR)).toBeCloseTo(snapToBeat(20.1, G, DUR), 6)
    expect(moveSectionStart(s, s[1].id, -5, G, DUR)).toBeCloseTo(0 + beat, 6)
    expect(moveSectionStart(s, s[1].id, 50, G, DUR)).toBeCloseTo(30 - beat, 6)
    expect(moveSectionStart(s, 'nao-existe', 5, G, DUR)).toBeNull()
  })

  it('uma dinâmica arrastada cola no tempo e anda livre pela música, até um tempo antes do fim', () => {
    const beat = beatSeconds(G)
    expect(moveCue(20.1, G, DUR)).toBeCloseTo(snapToBeat(20.1, G, DUR), 6)
    expect(moveCue(-3, G, DUR)).toBe(0)
    expect(moveCue(DUR + 9, G, DUR)).toBeCloseTo(DUR - beat, 6)
    expect(moveCue(99, null, 60)).toBe(59.5)
  })
})

describe('clockText', () => {
  it('minutos, segundos e o décimo com vírgula; trunca, nunca arredonda pra cima', () => {
    expect(clockText(4.86)).toBe('0:04,8')
    expect(clockText(65.999)).toBe('1:05,9')
    expect(clockText(65.999, false)).toBe('1:05')
    expect(clockText(-2)).toBe('0:00,0')
    expect(clockText(Number.NaN)).toBe('0:00,0')
    // 0,3 na conta binária é 0,2999...: não pode virar 0,2.
    expect(clockText(0.1 + 0.2)).toBe('0:00,3')
  })
})
