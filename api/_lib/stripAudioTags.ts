// Tira do áudio o texto que diz que música é (título, artista, álbum, capa), antes de ele ir pra
// um serviço de fora. O som não muda: só saem os blocos de etiqueta.
//
// - MP3 e AAC: ID3v2 no começo (um ou mais), ID3v1 (e o "TAG+") e APEv2 no fim.
// - WAV: os pedaços LIST (INFO) e id3 do RIFF; o tamanho do RIFF é refeito.
// - Outros formatos (M4A, FLAC, OGG) passam como estão: o app não sobe eles pra separar.

/** Formatos em que as etiquetas saem. */
export function canStripTags(ext: string): boolean {
  return ['mp3', 'aac', 'wav'].includes(ext.toLowerCase())
}

const ascii = (b: Uint8Array, at: number, text: string): boolean => {
  if (at < 0 || at + text.length > b.length) return false
  for (let i = 0; i < text.length; i++) if (b[at + i] !== text.charCodeAt(i)) return false
  return true
}

const syncsafe = (b: Uint8Array, at: number): number =>
  ((b[at] & 0x7f) << 21) | ((b[at + 1] & 0x7f) << 14) | ((b[at + 2] & 0x7f) << 7) | (b[at + 3] & 0x7f)

const le32 = (b: Uint8Array, at: number): number =>
  (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0

function stripMpeg(b: Uint8Array): Uint8Array {
  let start = 0
  // ID3v2 no começo, quantos houver (cabeçalho de 10 bytes, mais o rodapé quando a bandeira diz).
  while (ascii(b, start, 'ID3') && start + 10 <= b.length) {
    const size = syncsafe(b, start + 6)
    const footer = (b[start + 5] & 0x10) !== 0 ? 10 : 0
    start = Math.min(b.length, start + 10 + size + footer)
  }
  let end = b.length
  // No fim, em qualquer ordem: ID3v1 (128), "TAG+" (227) e APEv2 (rodapé de 32 com o tamanho).
  for (let changed = true; changed && end > start;) {
    changed = false
    if (end - 128 >= start && ascii(b, end - 128, 'TAG')) {
      end -= 128
      changed = true
      if (end - 227 >= start && ascii(b, end - 227, 'TAG+')) end -= 227
    }
    if (end - 32 >= start && ascii(b, end - 32, 'APETAGEX')) {
      const size = le32(b, end - 32 + 12)
      const hasHeader = (b[end - 32 + 23] & 0x80) !== 0
      const total = size + (hasHeader ? 32 : 0)
      if (total >= 32 && end - total >= start) {
        end -= total
        changed = true
      }
    }
  }
  return start === 0 && end === b.length ? b : b.subarray(start, end)
}

function stripWav(b: Uint8Array): Uint8Array {
  if (!ascii(b, 0, 'RIFF') || !ascii(b, 8, 'WAVE')) return b
  const keep: Uint8Array[] = [b.subarray(0, 12)]
  let removed = false
  let at = 12
  while (at + 8 <= b.length) {
    const size = le32(b, at + 4)
    const next = Math.min(b.length, at + 8 + size + (size & 1))
    if (ascii(b, at, 'LIST') || ascii(b, at, 'id3 ') || ascii(b, at, 'ID3 ')) removed = true
    else keep.push(b.subarray(at, next))
    at = next
  }
  if (!removed) return b
  if (at < b.length) keep.push(b.subarray(at))
  const total = keep.reduce((n, c) => n + c.length, 0)
  const out = new Uint8Array(total)
  let pos = 0
  for (const c of keep) { out.set(c, pos); pos += c.length }
  const riff = total - 8
  out[4] = riff & 0xff; out[5] = (riff >>> 8) & 0xff; out[6] = (riff >>> 16) & 0xff; out[7] = (riff >>> 24) & 0xff
  return out
}

/** O áudio sem as etiquetas (o mesmo array quando não havia nenhuma). */
export function stripAudioTags(bytes: Uint8Array, ext: string): Uint8Array {
  const e = ext.toLowerCase()
  if (e === 'mp3' || e === 'aac') return stripMpeg(bytes)
  if (e === 'wav') return stripWav(bytes)
  return bytes
}
