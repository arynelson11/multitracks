import { LIVE_NOTES_MAX } from '../../lib/liveNotes'

/** ANOTAÇÕES: o texto do painel REPERTÓRIOS do computador, grande e com as quebras de linha de quem escreveu. Só leitura. */
export function NotesView({ text }: { text: string }) {
  return (
    <div className="h-full overflow-y-auto overscroll-contain px-5 py-5">
      <div className="mx-auto max-w-3xl">
        <p data-anotacoes="" className="text-[clamp(21px,5.8cqw,30px)] leading-[1.4] font-medium break-words whitespace-pre-wrap text-ps-bone select-text">{text}</p>
        {/* O texto vem com teto: quem chegou nele sabe que tem mais. */}
        {text.length >= LIVE_NOTES_MAX && <p className="mt-4 text-ps-base leading-snug text-ps-mut">O texto continua no computador.</p>}
      </div>
    </div>
  )
}
