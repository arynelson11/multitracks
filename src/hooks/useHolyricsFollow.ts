// O Holyrics segue o palco (desenho 2026-11-28, abordagem A): a música que começa a tocar abre a
// letra dela no Holyrics, e cada seção vai pro slide dela 1 s antes de começar. O gancho só escuta
// o motor (o mesmo estado do HOST_STATE do Modo Ao Vivo): não mexe no áudio, no relógio, na troca
// de seção, no pulo agendado nem no AUTO. Falha do Holyrics só vai pro console (sem o código de
// acesso) e pro estado das Configurações: nada lança pro React, nada espera mais que o prazo, e um
// pedido por vez (o mais novo esperando passa na frente dos de antes).
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { HOLYRICS_TIMEOUT_MS, type HolyricsAction, type HolyricsResult } from '../lib/holyrics/request'
import {
  descriptionNameFor, normalizeTitle, pickLyricsId, sameTitleLyrics, sectionKindOf, slidesForSections,
  type HolyricsDescription, type HolyricsSlide, type LyricsResult,
} from '../lib/holyrics/match'
import {
  HOLYRICS_TEXTS, holyricsStatusOf, readHolyricsSettings, setHolyricsStatus, subscribeHolyricsSettings, type HolyricsSettings,
} from '../lib/holyrics/settings'
import { lineAt, parseLrc, pickSlide, timeModeOn, timePlanFor, type TimePlan } from '../lib/holyrics/lyricsTime'
import { splitSongName } from '../components/stage/buildStageView'
import type { Song } from '../types'

export interface HolyricsFollowInput {
  /** Ligado nas Configurações, no app de computador e com o código de acesso preenchido. */
  enabled: boolean
  songId: string | null
  /** O título da música, sem o artista (`holyricsTitleOf`). */
  songName: string | null
  /** O artista da música, pro desempate entre letras de título igual. */
  songArtist?: string | null
  isPlaying: boolean
  /** Segundos da música no relógio do motor. */
  position: () => number
  /** As seções da música atual. */
  markers: readonly { time: number; name: string }[]
  /** Pulo, repetição ou LOOP armado: a troca vai pela posição de verdade, sem a antecedência. */
  armed?: boolean
  /**
   * A letra sincronizada da música (LRC, a da tela de Letra). Casando com pelo menos 60% das frases,
   * o Holyrics segue frase por frase, no tempo do playback; senão, pelas seções (2026-11-29).
   */
  lyricsSynced?: string | null
}

export const HOLYRICS_LEAD_S = 1
export const HOLYRICS_POLL_MS = 100
/** A posição que volta mais que isto entre dois tiques é uma volta de verdade (LOOP, pulo pra trás, o operador). */
const BACK_JUMP_S = 0.5
// Logo depois do ShowLyrics a apresentação pode ainda ser a de antes (no Holyrics 2.30 deste Mac, as
// duas primeiras leituras vieram sem a letra e a 3ª, 500 ms depois, com ela): lê de novo a cada
// 250 ms, por até uns 3 s.
const PRESENTATION_READS = 12
const PRESENTATION_RETRY_MS = 250

type Call = (a: HolyricsAction, body?: unknown) => Promise<HolyricsResult>
type Marker = { time: number; name: string }

/** A letra aberta da música atual: sem `lyricsId` (sem título igual ou sem abrir), nada mexe no Holyrics. */
interface OpenSong {
  songId: string
  title: string
  artist: string | null
  lyricsId: string | null
  /** Os slides da letra aberta; nulo no Holyrics sem o include_slides (antes da 2.21). */
  slides: HolyricsSlide[] | null
  planKey: string | null
  plan: (number | null)[]
  /** O casamento da LRC com os slides, refeito quando a LRC ou os slides mudam. */
  timeLrc: string | null
  timeSlides: HolyricsSlide[] | null
  timePlan: TimePlan | null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms) })

/**
 * A apresentação do Holyrics é a letra que abrimos? Pela id da letra (`song_id`); sem ela, pelo nome,
 * que no 2.30 vem com mais coisa depois do título (o nome tem que começar com o título).
 */
function isOurs(data: unknown, lyricsId: string, title: string): data is Record<string, unknown> {
  if (!isRecord(data)) return false
  if (typeof data.type === 'string' && data.type !== 'song') return false
  if (data.song_id != null) return String(data.song_id) === lyricsId
  const want = normalizeTitle(title)
  if (typeof data.name === 'string' && data.name.trim()) return want !== '' && normalizeTitle(data.name).startsWith(want)
  return data.type === 'song'
}

/**
 * O Holyrics com a tela limpa pelo operador: F9 (tela vazia, "blank"), F10 (tela preta, "black") ou o
 * fundo ("wallpaper"), no `slide_type` da apresentação (2.20 ou mais novo). Aí o app não troca o
 * slide (Ruling holyrics-f9, rodada 2 da v1.4.29); sem o campo (Holyrics antigo), manda como antes.
 */
const CLEAR_SCREENS = new Set(['wallpaper', 'blank', 'black'])
const isClearScreen = (data: Record<string, unknown>) => typeof data.slide_type === 'string' && CLEAR_SCREENS.has(data.slide_type)

function slidesOf(data: Record<string, unknown>): HolyricsSlide[] | null {
  if (!Array.isArray(data.slides) || data.slides.length === 0) return null
  return data.slides.map((s, i) => {
    const r = isRecord(s) ? s : {}
    const index = typeof r.number === 'number' && Number.isInteger(r.number) && r.number >= 1 ? r.number - 1 : i
    const description = typeof r.slide_description === 'string' && r.slide_description.trim() ? r.slide_description : null
    return { index, description, text: typeof r.text === 'string' ? r.text : '' }
  })
}

const lyricsList = (data: unknown) =>
  (Array.isArray(data) ? data : []).filter((x): x is LyricsResult =>
    isRecord(x) && typeof x.title === 'string' && (typeof x.id === 'string' || typeof x.id === 'number'))

const descriptionList = (data: unknown): HolyricsDescription[] =>
  (Array.isArray(data) ? data : []).filter(isRecord).filter((d) => typeof d.name === 'string').map((d) => ({
    name: d.name as string,
    aliases: Array.isArray(d.aliases) ? d.aliases.filter((a): a is string => typeof a === 'string') : [],
  }))

const ordered = (markers: readonly Marker[]) =>
  markers.filter((m) => m && Number.isFinite(m.time)).slice().sort((a, b) => a.time - b.time)

/**
 * O começo da seção em que a posição está (a última marca com tempo até ela), pro modo pelo tempo:
 * sem marca antes, menos infinito (fica como antes, a última frase antes da posição).
 */
function sectionStart(markers: readonly Marker[], pos: number): number {
  let from = Number.NEGATIVE_INFINITY
  for (let i = 0; i < markers.length && markers[i].time <= pos; i++) from = markers[i].time
  return from
}

/** Toda a lógica, fora do React: o gancho só passa o estado novo e liga o play e o tique. */
function createFollower(initial: { input: HolyricsFollowInput; call: Call }) {
  let latest = initial
  const get = () => latest
  const st = {
    gen: 0,
    openedFor: null as string | null,
    song: null as OpenSong | null,
    lastTarget: undefined as number | undefined,
    lastPos: undefined as number | undefined,
    // Modo pelo tempo: a última frase vista e o último slide mandado (pro refrão repetido).
    lastLine: undefined as number | undefined,
    lastSlide: null as number | null,
    // Depois de uma volta de verdade, a próxima frase manda o slide mesmo sendo o mesmo.
    forceLine: false,
    // O começo da seção do último slide mandado no modo pelo tempo: com a tela vazia, só a frase de
    // outra seção reabre a letra (o Esc pro pastor falar não é desfeito pela frase seguinte).
    sentSection: undefined as number | undefined,
    descriptions: null as HolyricsDescription[] | null,
    busy: false,
    pending: null as (() => Promise<void>) | null,
  }
  const live = (gen: number) => gen === st.gen && get().input.enabled

  // Um pedido com prazo próprio (mesmo que o canal não responda): o que chega depois é descartado.
  async function send(action: HolyricsAction, body?: unknown): Promise<HolyricsResult> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<HolyricsResult>((resolve) => {
      timer = setTimeout(() => resolve({ ok: false, error: 'sem-resposta', detail: 'prazo' }), HOLYRICS_TIMEOUT_MS)
    })
    let r: HolyricsResult
    try {
      r = await Promise.race([Promise.resolve().then(() => get().call(action, body)), deadline])
    } catch (e) {
      // A mensagem do erro pode trazer o pedido (e o código): só o nome dele vai pro console.
      r = { ok: false, error: 'sem-resposta', detail: e instanceof Error ? e.name : 'erro' }
    } finally {
      clearTimeout(timer)
    }
    const status = holyricsStatusOf(r)
    if (status) setHolyricsStatus(status)
    if (!r.ok) console.warn(`[holyrics] ${action}: ${r.error}${r.detail ? ` (${r.detail})` : ''}`)
    return r
  }

  async function run() {
    if (st.busy) return
    st.busy = true
    try {
      while (st.pending) {
        const job = st.pending
        st.pending = null
        try {
          await job()
        } catch (e) {
          console.warn(`[holyrics] ${e instanceof Error ? e.name : 'erro'}`)
        }
      }
    } finally {
      st.busy = false
    }
  }
  const enqueue = (job: () => Promise<void>) => { st.pending = job; void run() }

  async function open(gen: number, songId: string, title: string, artist: string | null) {
    // Parou no meio (desligado): a próxima vez que ligar com a música tocando, abre de novo.
    const stop = () => { if (gen === st.gen) st.openedFor = null }
    const done = (lyricsId: string | null, slides: HolyricsSlide[] | null) => {
      if (gen === st.gen) st.song = { songId, title, artist, lyricsId, slides, planKey: null, plan: [], timeLrc: null, timeSlides: null, timePlan: null }
    }
    if (!live(gen)) return stop()
    if (!normalizeTitle(title)) return done(null, null)
    const found = await send('SearchLyrics', { text: title })
    if (!live(gen)) return stop()
    const list = found.ok ? lyricsList(found.data) : []
    const id = pickLyricsId(list, title, artist)
    if (!id) {
      // O Holyrics respondeu, mas sem letra de título igual: as Configurações dizem qual título faltou.
      // Duas ou mais iguais sem desempate pelo artista: não abre e só vai pro console.
      if (found.ok && sameTitleLyrics(list, title).length === 0) setHolyricsStatus({ ok: false, text: HOLYRICS_TEXTS.notFound(title) })
      else if (found.ok) console.warn('[holyrics] SearchLyrics: mais de uma letra com o mesmo título, nenhuma aberta')
      return done(null, null)
    }
    // O título que bateu (o da letra no Holyrics) é o que a conferência e o plano usam.
    title = list.find((r) => String(r.id) === id)?.title ?? title
    const shown = await send('ShowLyrics', { id })
    if (!live(gen)) return stop()
    if (!shown.ok) return done(null, null)
    let slides: HolyricsSlide[] | null = null
    for (let i = 0; i < PRESENTATION_READS; i++) {
      if (i > 0) {
        await sleep(PRESENTATION_RETRY_MS)
        if (!live(gen)) return stop()
      }
      const pres = await send('GetCurrentPresentation', { include_slides: true })
      if (!live(gen)) return stop()
      // Leitura que falhou ou estourou o prazo: lê de novo (revisão, achado 8).
      if (!pres.ok) continue
      if (isOurs(pres.data, id, title)) {
        slides = slidesOf(pres.data)
        break
      }
    }
    if (!st.descriptions) {
      const d = await send('GetSlideDescriptions')
      if (!live(gen)) return stop()
      if (d.ok) st.descriptions = descriptionList(d.data)
    }
    done(id, slides)
  }

  // O slide da seção só vai se a apresentação ainda for a letra aberta (o operador pode ter aberto
  // outra coisa). Sem os slides da abertura, a conferência pede eles (Holyrics 2.21 ou mais novo; o
  // mais antigo ignora o pedido) e, vindo, a seção vai pelo índice (revisão, achado 8).
  async function section(gen: number, song: OpenSong, target: number, markers: readonly Marker[]) {
    if (!live(gen)) return
    const askSlides = !song.slides
    const now = await send('GetCurrentPresentation', askSlides ? { include_slides: true } : {})
    if (!live(gen) || !now.ok) return
    // Tela vazia (o Esc no meio da música): a seção nova reabre a letra no slide dela (2026-11-29).
    if (now.data === null) return reshow(gen, song, () => planOf(song, markers)[target], () => byDescription(target, markers))
    if (!song.lyricsId || !isOurs(now.data, song.lyricsId, song.title)) return
    // Tela limpa pelo F9, F10 ou o fundo: a seção conta como mandada e a próxima troca tenta de novo.
    if (isClearScreen(now.data)) return
    if (askSlides) {
      const slides = slidesOf(now.data)
      if (slides) {
        song.slides = slides
        song.planKey = null
      }
    }
    if (song.slides) {
      const index = planOf(song, markers)[target]
      if (index != null) await send('ActionGoToIndex', { index })
      return
    }
    await byDescription(target, markers)
  }

  // Pelo nome da descrição o Holyrics vai sempre pro 1º bloco dela: só a 1ª vez de cada tipo manda.
  async function byDescription(target: number, markers: readonly Marker[]) {
    const kind = sectionKindOf(markers[target].name)
    if (!kind || markers.slice(0, target).some((m) => sectionKindOf(m.name) === kind)) return
    const name = descriptionNameFor(kind, st.descriptions ?? undefined)
    if (name) await send('ActionGoToSlideDescription', { name })
  }

  /**
   * A tela do Holyrics vazia (o Esc, ajuste depois do teste do dono, 2026-11-29): reabre a letra desta
   * música, a já achada (sem ela, busca de novo), direto no slide da seção (`initial_index`, 2.23 ou
   * mais novo); confere quando ela aparece e, se o Holyrics abriu em outro slide, vai pro da seção.
   */
  async function reshow(gen: number, song: OpenSong, wanted: () => number | null, noSlides?: () => Promise<void>) {
    if (!song.lyricsId) {
      if (!normalizeTitle(song.title)) return
      const found = await send('SearchLyrics', { text: song.title })
      if (!live(gen)) return
      const list = found.ok ? lyricsList(found.data) : []
      const picked = pickLyricsId(list, song.title, song.artist)
      if (!picked) {
        if (found.ok && sameTitleLyrics(list, song.title).length === 0) setHolyricsStatus({ ok: false, text: HOLYRICS_TEXTS.notFound(song.title) })
        return
      }
      song.lyricsId = picked
      song.title = list.find((r) => String(r.id) === picked)?.title ?? song.title
      song.planKey = null
    }
    const id = song.lyricsId
    const index = song.slides ? wanted() : null
    const shown = await send('ShowLyrics', index != null ? { id, initial_index: index } : { id })
    if (!live(gen) || !shown.ok) return
    let pres: Record<string, unknown> | null = null
    for (let i = 0; i < PRESENTATION_READS && !pres; i++) {
      if (i > 0) {
        await sleep(PRESENTATION_RETRY_MS)
        if (!live(gen)) return
      }
      const r = await send('GetCurrentPresentation', song.slides ? {} : { include_slides: true })
      if (!live(gen)) return
      if (r.ok && isOurs(r.data, id, song.title)) pres = r.data
    }
    if (!pres) return
    if (!song.slides) {
      const slides = slidesOf(pres)
      if (slides) {
        song.slides = slides
        song.planKey = null
      }
    }
    if (song.slides) {
      const want = index ?? wanted()
      if (want != null && pres.slide_number !== want + 1) await send('ActionGoToIndex', { index: want })
      return
    }
    await noSlides?.()
  }

  /** O casamento da LRC desta música com os slides, quando vale o modo pelo tempo; senão, nulo. */
  function timePlanOf(song: OpenSong): TimePlan | null {
    const lrc = get().input.lyricsSynced
    if (!lrc || !song.slides) return null
    if (song.timeLrc !== lrc || song.timeSlides !== song.slides) {
      song.timePlan = timePlanFor(parseLrc(lrc), song.slides, song.title)
      song.timeLrc = lrc
      song.timeSlides = song.slides
    }
    return song.timePlan && timeModeOn(song.timePlan) ? song.timePlan : null
  }

  /** O slide da frase de agora no modo pelo tempo (e guarda a frase e o slide), ou o da seção de agora. */
  function wantedNow(song: OpenSong): number | null {
    const plan = timePlanOf(song)
    if (plan) {
      const { input } = get()
      let pos = Number.NaN
      try { pos = input.position() } catch { /* sem posição */ }
      if (!Number.isFinite(pos)) return null
      const from = sectionStart(ordered(input.markers), pos)
      const line = lineAt(plan, pos, input.armed ? 0 : HOLYRICS_LEAD_S, from - HOLYRICS_LEAD_S)
      st.lastLine = line
      st.sentSection = line >= 0 ? sectionStart(ordered(input.markers), plan.lines[line].time + HOLYRICS_LEAD_S) : from
      if (line < 0) return null
      const slide = pickSlide(plan.lines[line].slides, st.lastSlide)
      if (slide != null) st.lastSlide = slide
      return slide
    }
    const { target, markers } = targetNow()
    st.lastTarget = target
    return target >= 0 ? planOf(song, markers)[target] : null
  }

  // Modo pelo tempo: o slide da frase, se a apresentação ainda é a letra aberta (o operador pode ter
  // aberto outra coisa). Com a tela vazia, reabre a letra nele só na troca de seção (`reopen`), como
  // no modo pelas seções; a frase seguinte na mesma seção não desfaz o Esc (rodada 1 da v1.4.29).
  async function goToSlide(gen: number, song: OpenSong, slide: number, reopen: boolean) {
    if (!live(gen)) return
    const now = await send('GetCurrentPresentation', {})
    if (!live(gen) || !now.ok) return
    if (now.data === null) return reopen ? reshow(gen, song, () => slide) : undefined
    if (!song.lyricsId || !isOurs(now.data, song.lyricsId, song.title)) return
    // Tela limpa pelo F9, F10 ou o fundo: a frase conta como mandada e a próxima troca tenta de novo.
    if (isClearScreen(now.data)) return
    if (now.data.slide_number === slide + 1) return
    await send('ActionGoToIndex', { index: slide })
  }

  // PLAY de novo nesta música: só a tela vazia reabre a letra; com a letra desta música ou outra
  // coisa na tela, nada (o operador pode ter passado na mão ou aberto um versículo).
  async function replay(gen: number, song: OpenSong) {
    if (!live(gen)) return
    const now = await send('GetCurrentPresentation', {})
    if (!live(gen) || !now.ok || now.data !== null) return
    // A conta da seção (ou da frase) de agora fica guardada, pro tique não mandar o mesmo de novo.
    const { target, markers } = targetNow()
    await reshow(gen, song, () => wantedNow(song), () => (target >= 0 ? byDescription(target, markers) : Promise.resolve()))
  }

  /** A seção alvo da posição de agora (a mesma conta do tique), sem mexer no que o tique guarda. */
  function targetNow(): { target: number; markers: Marker[] } {
    const { input } = get()
    const markers = ordered(input.markers)
    let pos = Number.NaN
    try { pos = input.position() } catch { /* sem posição: antes da 1ª seção */ }
    const lead = input.armed ? 0 : HOLYRICS_LEAD_S
    let target = -1
    if (Number.isFinite(pos)) for (let i = 0; i < markers.length && markers[i].time - lead <= pos; i++) target = i
    return { target, markers }
  }

  function stopAll() {
    st.gen++
    st.pending = null
    st.openedFor = null
    st.song = null
  }

  function planOf(song: OpenSong, markers: readonly Marker[]): (number | null)[] {
    const names = markers.map((m) => m.name)
    const key = `${JSON.stringify(names)}|${st.descriptions?.length ?? -1}`
    if (song.planKey !== key && song.slides) {
      song.plan = slidesForSections(song.slides, names, song.title, st.descriptions ?? undefined)
      song.planKey = key
    }
    return song.plan
  }

  return {
    /**
     * O estado da renderização mais nova (o tique e os pedidos leem daqui). Outro canal (endereço ou
     * código novos) ou a chave desligando param tudo: tocando, a letra abre de novo com o canal novo
     * (revisão, achado 9; senão o código digitado pela metade gastava a abertura da música).
     */
    update(next: { input: HolyricsFollowInput; call: Call }) {
      const reset = next.call !== latest.call || (latest.input.enabled && !next.input.enabled)
      latest = next
      if (reset) stopAll()
    },
    /**
     * A música tocando: abre a letra na primeira vez dela. Depois, no PLAY de novo, só a tela vazia do
     * Holyrics reabre (ajuste de 2026-11-29); pausar e voltar com a letra na tela não manda nada.
     */
    play(songId: string, title: string, artist: string | null) {
      if (songId === st.openedFor) {
        const song = st.song
        if (song && song.songId === songId) {
          const gen = st.gen
          enqueue(() => replay(gen, song))
        }
        return
      }
      st.gen++
      st.openedFor = songId
      st.song = null
      st.lastTarget = undefined
      st.lastPos = undefined
      st.lastLine = undefined
      st.lastSlide = null
      st.forceLine = false
      st.sentSection = undefined
      const gen = st.gen
      enqueue(() => open(gen, songId, title, artist))
    },
    /** A cada tique: a seção alvo mudou (também por pulo, LOOP ou SALTO)? Manda o slide dela, uma vez. */
    tick() {
      const { input } = get()
      if (!input.enabled || !input.isPlaying) return
      const song = st.song
      if (!song || song.songId !== input.songId) return
      let pos: number
      try { pos = input.position() } catch { return }
      if (!Number.isFinite(pos)) return
      // A música voltou de verdade (LOOP, pulo pra trás): a seção em que ela cai vai de novo, uma vez,
      // mesmo sendo a mesma (o operador pode ter passado os slides do bloco; revisão, achado 10).
      const back = st.lastPos !== undefined && pos < st.lastPos - BACK_JUMP_S
      st.lastPos = pos
      if (back) {
        st.lastTarget = undefined
        st.lastLine = undefined
        st.forceLine = true
        // A volta de verdade (LOOP, pulo pra trás) conta como seção nova, como no modo pelas seções.
        st.sentSection = undefined
      }
      const gen0 = st.gen
      // Modo pelo tempo (a LRC casando com os slides): o slide da última frase cujo tempo menos 1 s já
      // passou, só quando muda; pulo, LOOP e SALTO recalculam pela posição (2026-11-29). A frase de
      // antes do começo da seção em que a música está não conta: depois de um pulo ou LOOP, até a 1ª
      // frase da seção de destino a tela fica como estava (rodada 1 da v1.4.29).
      const markers = ordered(input.markers)
      const timePlan = timePlanOf(song)
      if (timePlan) {
        const from = sectionStart(markers, pos)
        // A 1ª frase da seção cantada um pouco antes da marca (a anacruse; a seção fica no compasso)
        // conta: vale a frase que começa até 1 s antes da seção (rodada 2 da v1.4.29).
        const line = lineAt(timePlan, pos, input.armed ? 0 : HOLYRICS_LEAD_S, from - HOLYRICS_LEAD_S)
        if (line === st.lastLine) return
        if (input.armed && st.lastLine !== undefined && line < st.lastLine) return
        st.lastLine = line
        if (line < 0) return
        const slide = pickSlide(timePlan.lines[line].slides, st.lastSlide)
        if (slide == null || (slide === st.lastSlide && !st.forceLine)) return
        st.forceLine = false
        st.lastSlide = slide
        // Pra reabrir, a frase que começa até 1 s antes da próxima seção conta como dessa seção (a
        // anacruse, mandada ainda na seção de antes; rodada 2 da v1.4.29).
        const lineSection = sectionStart(markers, timePlan.lines[line].time + HOLYRICS_LEAD_S)
        const reopen = lineSection !== st.sentSection
        st.sentSection = lineSection
        enqueue(() => goToSlide(gen0, song, slide, reopen))
        return
      }
      const lead = input.armed ? 0 : HOLYRICS_LEAD_S
      let target = -1
      for (let i = 0; i < markers.length && markers[i].time - lead <= pos; i++) target = i
      if (target === st.lastTarget) return
      // Armar pulo ou LOOP no segundo de antecedência tira a antecedência: sem a música voltar, a tela
      // não volta pra seção de antes (revisão, achado 4).
      if (input.armed && st.lastTarget !== undefined && target < st.lastTarget) return
      st.lastTarget = target
      if (target < 0) return
      const gen = st.gen
      // Com os slides, a seção sem slide no plano nem pede nada.
      if (song.slides && planOf(song, markers)[target] == null) return
      enqueue(() => section(gen, song, target, markers))
    },
    stop: () => stopAll(),
  }
}

/**
 * O título e o artista da música como o palco mostra (revisão, achado 1): a Biblioteca e a separação
 * gravam o nome "Artista - Título", e o Holyrics tem a letra só pelo título.
 */
export function holyricsTitleOf(song: Pick<Song, 'name' | 'artist'> | undefined): { title: string | null; artist: string | null } {
  if (!song || typeof song.name !== 'string') return { title: null, artist: null }
  const { title, artist } = splitSongName(song)
  return { title, artist: artist ?? null }
}

/** As Configurações do Holyrics, ao vivo (o App liga o gancho por elas). */
export function useHolyricsSettings(): HolyricsSettings {
  return useSyncExternalStore(subscribeHolyricsSettings, readHolyricsSettings, readHolyricsSettings)
}

export function useHolyricsFollow(input: HolyricsFollowInput, call: Call): void {
  const [follower] = useState(() => createFollower({ input, call }))
  useLayoutEffect(() => { follower.update({ input, call }) })
  const { enabled, isPlaying, songId, songName, songArtist } = input

  // O `call` entra pra abrir de novo com o canal novo (o update do layout já parou o antigo).
  useEffect(() => {
    if (enabled && isPlaying && songId) follower.play(songId, songName ?? '', songArtist ?? null)
  }, [follower, enabled, isPlaying, songId, songName, songArtist, call])

  useEffect(() => {
    if (!enabled || !isPlaying) return
    const t = setInterval(() => follower.tick(), HOLYRICS_POLL_MS)
    return () => clearInterval(t)
  }, [follower, enabled, isPlaying])

  useEffect(() => () => follower.stop(), [follower])
}
