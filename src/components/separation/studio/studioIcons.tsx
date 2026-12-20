import { AudioLines, Drum, Guitar, ListMusic, Megaphone, MicVocal, Piano } from 'lucide-react'
import type { TrackKind } from '../../../lib/separation/tracks'
import { cx } from '../../ui'
import { Icon } from '../../stage/icons'

// Os desenhos que só a mesa usa. Os de instrumento são da lucide, a família do app; a clave de fá (o
// baixo) e o SEGUIR ela não tem: saíram do protótipo aprovado, no mesmo traço.
const SVG = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: false } as const

function BassClef({ className }: { className?: string }) {
  return (
    <svg {...SVG} className={className}>
      <path d="M4.6 9.2a5.4 5.4 0 0 1 10.8-.6c0 5.4-4 9.6-10.4 12" />
      <circle cx="6.6" cy="9.6" r="1.7" fill="currentColor" />
      <circle cx="19.6" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="19.6" cy="11.4" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function FollowIcon({ className }: { className?: string }) {
  return <svg {...SVG} className={className}><path d="M12 4v16" /><path d="M4 8v8" /><path d="m16 8 4 4-4 4" /></svg>
}

const LUCIDE = { guia: Megaphone, bateria: Drum, guitarra: Guitar, piano: Piano, voz: MicVocal, outros: AudioLines } as const

/** O instrumento da faixa: decoração, o nome está escrito ao lado. */
export function TrackIcon({ kind, className }: { kind: TrackKind; className?: string }) {
  const cls = cx('shrink-0', className)
  if (kind === 'click') return <Icon name="metro" className={cls} />
  if (kind === 'baixo') return <BassClef className={cls} />
  const Drawing = LUCIDE[kind]
  return <Drawing aria-hidden="true" className={cls} />
}

/** LEVAR PRO MULTITRACKS: a música na lista. */
export function SendIcon({ className }: { className?: string }) {
  return <ListMusic aria-hidden="true" className={className} />
}
