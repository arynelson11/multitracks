import type { ReactNode } from 'react'
import { AudioLines, Drum, Guitar, Megaphone, MicVocal, Piano } from 'lucide-react'
import { trackKind, type TrackKind } from '../../../../lib/separation/tracks'
import { Icon } from '../../../stage/icons'

/** A clave de fá do protótipo (o lucide não tem desenho de baixo), no traço dos outros. */
const bassClef = (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.6 9.2a5.4 5.4 0 0 1 10.8-.6c0 5.4-4 9.6-10.4 12" />
    <circle cx="6.6" cy="9.6" r="1.7" fill="currentColor" />
    <circle cx="19.6" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="19.6" cy="11.4" r="1.1" fill="currentColor" stroke="none" />
  </svg>
)

const GLYPHS: Record<TrackKind, ReactNode> = {
  click: <Icon name="metro" />, guia: <Megaphone size={20} />, bateria: <Drum size={20} />, baixo: bassClef,
  guitarra: <Guitar size={20} />, piano: <Piano size={20} />, voz: <MicVocal size={20} />, outros: <AudioLines size={20} />,
}

/** O desenho do instrumento da faixa, na cor dela (que vem do dado). Decoração: o nome está ao lado. */
export function TrackGlyph({ track, color }: { track: { id: string; name: string }; color: string }) {
  return <span aria-hidden="true" className="flex shrink-0" style={{ color }}>{GLYPHS[trackKind(track)]}</span>
}
