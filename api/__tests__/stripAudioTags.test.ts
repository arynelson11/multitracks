import { describe, expect, it } from 'vitest'
import { canStripTags, stripAudioTags } from '../_lib/stripAudioTags.js'

// A cópia que vai pra MVSEP sai sem as etiquetas de dentro do arquivo (título, artista, capa).

const text = (s: string) => Array.from(s, (c) => c.charCodeAt(0))
const bytes = (...parts: number[][]) => new Uint8Array(parts.flat())
// Um "som" que não é etiqueta: dois quadros MPEG falsos.
const AUDIO = [0xff, 0xfb, 0x90, 0x44, 1, 2, 3, 4, 0xff, 0xfb, 0x90, 0x44, 5, 6, 7, 8]

function id3v2(body: number[], footer = false): number[] {
  const n = body.length
  const size = [(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]
  const head = [...text('ID3'), 4, 0, footer ? 0x10 : 0, ...size]
  return footer ? [...head, ...body, ...text('3DI'), 4, 0, 0x10, ...size] : [...head, ...body]
}
const id3v1 = (title: string) => [...text('TAG'), ...text(title.padEnd(125, '\0'))]
function ape(items: number[], header: boolean): number[] {
  const size = items.length + 32
  const le = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff]
  const block = (isHeader: boolean) => [...text('APETAGEX'), ...le(2000), ...le(size), ...le(1), 0, 0, 0, header ? 0x80 | (isHeader ? 0x20 : 0) : 0, 0, 0, 0, 0, 0, 0, 0, 0]
  return [...(header ? block(true) : []), ...items, ...block(false)]
}

describe('stripAudioTags no MP3 e no AAC', () => {
  it('tira o ID3v2 do começo (também dois seguidos e com rodapé)', () => {
    const tag = id3v2(text('TIT2 Minha Musica / TPE1 Artista'))
    expect(Array.from(stripAudioTags(bytes(tag, AUDIO), 'mp3'))).toEqual(AUDIO)
    expect(Array.from(stripAudioTags(bytes(tag, id3v2(text('APIC capa')), AUDIO), 'mp3'))).toEqual(AUDIO)
    expect(Array.from(stripAudioTags(bytes(id3v2(text('TIT2 x'), true), AUDIO), 'aac'))).toEqual(AUDIO)
  })

  it('tira o ID3v1, o TAG+ e o APEv2 do fim, em qualquer ordem', () => {
    expect(Array.from(stripAudioTags(bytes(AUDIO, id3v1('Minha Musica')), 'mp3'))).toEqual(AUDIO)
    const plus = [...text('TAG+'), ...new Array(223).fill(0x41)]
    expect(Array.from(stripAudioTags(bytes(AUDIO, plus, id3v1('x')), 'mp3'))).toEqual(AUDIO)
    expect(Array.from(stripAudioTags(bytes(AUDIO, ape(text('Title=Minha'), true), id3v1('x')), 'MP3'))).toEqual(AUDIO)
    expect(Array.from(stripAudioTags(bytes(id3v2(text('a')), AUDIO, ape(text('Artist=B'), false)), 'mp3'))).toEqual(AUDIO)
  })

  it('sem etiqueta: devolve o mesmo áudio, sem copiar', () => {
    const b = bytes(AUDIO)
    expect(stripAudioTags(b, 'mp3')).toBe(b)
  })

  it('etiqueta que diz ser maior que o arquivo não estoura', () => {
    const broken = bytes([...text('ID3'), 4, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f], AUDIO)
    expect(stripAudioTags(broken, 'mp3').length).toBe(0)
  })
})

describe('stripAudioTags no WAV', () => {
  const le = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >> 24) & 0xff]
  const chunk = (id: string, body: number[]) => [...text(id), ...le(body.length), ...body, ...(body.length & 1 ? [0] : [])]
  const wav = (...chunks: number[][]) => {
    const inner = [...text('WAVE'), ...chunks.flat()]
    return bytes([...text('RIFF'), ...le(inner.length), ...inner])
  }
  const fmt = chunk('fmt ', new Array(16).fill(1))
  const data = chunk('data', [9, 8, 7, 6])

  it('tira o LIST (INFO) e o id3, e refaz o tamanho do RIFF', () => {
    const out = stripAudioTags(wav(fmt, chunk('LIST', text('INFOINAM Minha Musica')), data, chunk('id3 ', text('ID3x'))), 'wav')
    expect(Array.from(out)).toEqual(Array.from(wav(fmt, data)))
  })

  it('sem etiqueta ou sem RIFF: devolve o mesmo', () => {
    const plain = wav(fmt, data)
    expect(stripAudioTags(plain, 'wav')).toBe(plain)
    const notRiff = bytes(AUDIO)
    expect(stripAudioTags(notRiff, 'wav')).toBe(notRiff)
  })
})

describe('canStripTags', () => {
  it('MP3, AAC e WAV; o resto passa como está', () => {
    expect(['mp3', 'MP3', 'aac', 'wav'].map(canStripTags)).toEqual([true, true, true, true])
    expect(['m4a', 'flac', 'ogg'].map(canStripTags)).toEqual([false, false, false])
    const b = bytes(id3v2(text('x')), AUDIO)
    expect(stripAudioTags(b, 'm4a')).toBe(b)
  })
})
