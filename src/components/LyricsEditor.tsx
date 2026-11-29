import { useEffect, useId, useRef, useState } from 'react';
import { Loader2, Save, Search, Sparkles } from 'lucide-react';
import { searchLyrics } from '../lib/supabase';
import { lyricsSaveBlocked, lyricsSongOf, type LyricsData, type LyricsSaveResult, type LyricsSong } from '../lib/lyricsSave';
import { firstSungTime, formatTimeInput, parseTimeInput, shiftLrc } from '../lib/lyricsShift';
import { CHORD_SHEET_KEYS, chordKeyName, chordSheetKey, setChordSheetKey, stageSheetKey } from '../lib/chordTranspose';
import { chordSearchUrl } from '../lib/chordSearch';
import { openExternalUrl } from '../lib/desktop';
import { parseKey } from '../lib/pitchRules';
import { Button, Notice, Select, TabPanel, Tabs, TextArea, TextField } from './ui';
import { StageDialog } from './stage/StageDialog';
import { dialogOf, useBusyFocus } from './stage/useBusyFocus';

type EditorTab = 'lyrics' | 'chords';
const TABS: { value: EditorTab; label: string }[] = [{ value: 'lyrics', label: 'Letra' }, { value: 'chords', label: 'Cifra' }];

interface LyricsEditorProps {
  // A música ativa quando o editor abriu. O editor guarda essa música (a id, o nome e a duração da
  // busca) e grava sempre nela, mesmo que a música ativa mude com ele aberto (manutenção 2026-11-27).
  song: LyricsSong;
  // A música do editor ainda está no repertório? Fora dele, o Salvar desliga e a janela avisa.
  songInPlaylist?: boolean;
  // Persiste na música da id: atualiza o estado local e tenta salvar na nuvem. true: salvou na
  // nuvem; false: só no aparelho; 'missing': a música saiu do repertório e nada foi gravado.
  onSave: (songId: string, data: LyricsData) => Promise<LyricsSaveResult>;
  onClose: () => void;
  // O TOM do app na música do editor, ao vivo (o App lê do repertório): pro "O palco toca em X".
  stagePitch?: number;
}

const MISSING_TEXT = 'Esta música saiu do repertório, então a letra e a cifra não podem ser salvas nela. O texto continua aqui pra você copiar.';
// O deslocamento que levaria a letra pra antes de 0:00 é recusado (revisão da v1.4.30).
const SHIFT_REFUSED = 'Esse tempo levaria a letra pra antes de 0:00.';
// O passo dos botões do ajuste do tempo da letra sincronizada, em segundos.
const NUDGE_S = 0.5;

/** O tom escrito ("A#", "Lá m", "C#m") pelo nome da lista do "A cifra está em"; vazio se não der pra ler. */
function sheetKeyOption(key: string | null | undefined): string {
  const k = parseKey(key);
  return k ? chordKeyName(k.semitone, k.minor) : '';
}

export function LyricsEditor({ song: songProp, songInPlaylist = true, onSave, onClose, stagePitch = 0 }: LyricsEditorProps) {
  // A música de quando abriu: a prop pode passar a ser a nova música ativa, o editor não segue.
  // Só o que o editor precisa (revisão M6): a música que saiu do repertório não fica presa aqui com os canais.
  const [song] = useState(() => lyricsSongOf(songProp));
  const [artist, setArtist] = useState(song.artist || '');
  const [lyrics, setLyrics] = useState(song.lyrics || '');
  const [lyricsSynced, setLyricsSynced] = useState<string | null>(song.lyricsSynced || null);
  const [chords, setChords] = useState(song.chords || '');
  const [tab, setTab] = useState<EditorTab>('lyrics');
  const tabsId = useId();
  const sheetKeyHelpId = useId();
  // O tom em que a cifra está (v1.4.31): o da linha "Tom:" dela ou, sem ela, o tom original da música.
  // O palco mostra a cifra no tom que ele toca; trocar aqui escreve a linha "Tom:" no topo do texto.
  const sheetKey = sheetKeyOption(chordSheetKey(chords) ?? song.originalKey);
  // O tom em que o palco mostra a cifra (o original mais o TOM), pra conferir ao lado.
  const stageKey = stageSheetKey(chords, song.originalKey, stagePitch);
  const stageKeyId = useId();
  const hasChords = chords.trim() !== '';

  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  // O App disse, na hora de gravar, que a música tinha saído do repertório.
  const [missingOnSave, setMissingOnSave] = useState(false);
  const missing = !songInPlaylist || missingOnSave;
  // O desligado do Salvar e a guarda do clique, pela mesma regra (lyricsSaveBlocked, com teste).
  const saveBlocked = lyricsSaveBlocked({ songInPlaylist, missingOnSave, saving });
  // O último texto salvo (o da música, até o primeiro Salvar que deu certo). Com alteração, o Esc e
  // o toque fora não fecham (só o X), pra não jogar fora a letra e a cifra digitadas.
  const [saved, setSaved] = useState({ lyrics: song.lyrics || '', lyricsSynced: song.lyricsSynced || null, chords: song.chords || '' });
  const dirty = lyrics !== saved.lyrics || chords !== saved.chords || lyricsSynced !== saved.lyricsSynced;

  // O ajuste do tempo da letra sincronizada (2026-11-29): a LRC do LRCLIB é da gravação, e a
  // multitrack pode começar antes ou depois. O campo mostra quando a 1ª frase é cantada; escrever outro
  // tempo (ao sair do campo ou no Enter) ou tocar nos botões desloca a letra inteira, e o Salvar grava.
  const firstSung = lyricsSynced ? firstSungTime(lyricsSynced) : null;
  // O −0,5 s fica desligado com a 1ª linha com texto a menos de 0,5 s (iria pra antes de 0:00); as
  // linhas vazias ou só com ♪ não contam, vão pra 0:00 (Ruling cifra-m6).
  const canNudgeBack = firstSung == null || Math.round((firstSung - NUDGE_S) * 1000) >= 0;
  const [timeDraft, setTimeDraft] = useState<string | null>(null);
  const [shiftMsg, setShiftMsg] = useState<string | null>(null);
  const shiftSynced = (delta: number) => {
    if (!lyricsSynced || delta === 0) return;
    const shifted = shiftLrc(lyricsSynced, delta);
    // Recusado: a letra fica como estava, o campo volta pro tempo de antes e a frase curta diz por quê.
    if (shifted == null) { setShiftMsg(SHIFT_REFUSED); return; }
    setShiftMsg(null);
    setLyricsSynced(shifted);
  };
  // O toque que leva a 1ª linha com texto a menos de 0,5 s desliga o −0,5 s: o foco vai antes pro
  // +0,5 s, pra não cair na página (a regra dos botões que desligam, revisão das telas I1).
  const nudgeBack = () => {
    const willDisable = firstSung != null && Math.round((firstSung - 2 * NUDGE_S) * 1000) < 0;
    shiftSynced(-NUDGE_S);
    if (willDisable) contentRef.current?.querySelector<HTMLButtonElement>('[data-nudge="forward"]')?.focus({ preventScroll: true });
  };
  const commitTimeDraft = () => {
    if (timeDraft == null) return;
    const wanted = parseTimeInput(timeDraft);
    if (wanted != null && firstSung != null) shiftSynced(wanted - firstSung);
    setTimeDraft(null);
  };

  // O foco nos botões que desligam (revisão das telas, I1 e N1, useBusyFocus, o mesmo dos pads): o Salvar
  // salvando e o Buscar letra buscando levam o foco pra janela e, no fim, devolvem pro botão (ou pra
  // janela, se ele ficou desligado), só se o foco estiver perdido ou na janela.
  const contentRef = useRef<HTMLDivElement>(null);
  const busyFocus = useBusyFocus(contentRef, saving || searching);
  // A música saiu do repertório com o foco no Salvar: ele desliga e o foco vai pra janela.
  useEffect(() => {
    if (!missing) return;
    const dialog = dialogOf(contentRef.current);
    const active = document.activeElement;
    if (active === dialog?.querySelector('[data-send="save"]') || active === document.body) dialog?.focus({ preventScroll: true });
  }, [missing]);

  const handleSearch = async () => {
    setSearching(true);
    setSearchMsg(null);
    busyFocus.hold();
    try {
      const result = await searchLyrics(artist, song.name, song.duration);
      if (result && (result.plain || result.synced)) {
        if (result.plain) setLyrics(result.plain);
        setLyricsSynced(result.synced);
        setSearchMsg(`Letra encontrada via ${result.source}${result.synced ? ' (sincronizada)' : ''}.`);
      } else {
        setSearchMsg('Nenhuma letra encontrada. Confira o nome/artista ou cole manualmente.');
      }
    } catch {
      setSearchMsg('Falha na busca. Verifique a conexão ou cole manualmente.');
    } finally {
      busyFocus.release('search');
      setSearching(false);
    }
  };

  const handleSave = async () => {
    if (saveBlocked) return;
    setSaving(true);
    setSaveMsg(null);
    busyFocus.hold();
    try {
      const cloud = await onSave(song.id, {
        lyrics: lyrics.trim() || null,
        lyricsSynced: lyricsSynced,
        chords: chords.trim() || null,
      });
      if (cloud === 'missing') { setMissingOnSave(true); return; }
      setSaved({ lyrics, lyricsSynced, chords });
      setSaveMsg(cloud ? 'Salvo na nuvem e no aparelho.' : 'Salvo só no aparelho (a música não está na biblioteca da nuvem).');
    } catch {
      setSaveMsg('Erro ao salvar.');
    } finally {
      busyFocus.release('save');
      setSaving(false);
    }
  };

  return (
    <StageDialog
      open
      title="Letra e cifra"
      size="lg"
      onClose={onClose}
      dismissible={!dirty}
      footer={
        <>
          {saveMsg && <p role="status" className="mr-auto self-center text-ps-sm text-ps-mut break-words">{saveMsg}</p>}
          <Button
            tone="primary" data-send="save"
            icon={saving ? <Loader2 size={16} className="animate-spin motion-reduce:animate-none" /> : <Save size={16} />}
            disabled={saveBlocked}
            onClick={handleSave}
          >
            Salvar
          </Button>
        </>
      }
    >
      <div ref={contentRef} className="flex flex-col gap-4">
        <p className="text-ps-mut break-words">{song.name}</p>
        {missing && <Notice tone="alert" role="alert">{MISSING_TEXT}</Notice>}

        {/* Busca automática da letra pelo artista e pelo nome da música */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-end gap-2">
            <TextField
              label="Artista (para a busca)" value={artist} onChange={(e) => setArtist(e.target.value)}
              placeholder="Ex.: Aline Barros" className="min-w-48 flex-1"
            />
            <Button
              data-send="search"
              icon={searching ? <Loader2 size={16} className="animate-spin motion-reduce:animate-none" /> : <Sparkles size={16} />}
              disabled={searching}
              onClick={handleSearch}
            >
              Buscar letra
            </Button>
          </div>
          {searchMsg && <Notice role="status">{searchMsg}</Notice>}
        </div>

        <div className="flex flex-col gap-3">
          <Tabs id={tabsId} aria-label="Letra ou cifra" tabs={TABS} value={tab} onChange={setTab} />
          <TabPanel tabsId={tabsId} value={tab} className="flex flex-col gap-2">
            {tab === 'lyrics' ? (
              <>
                {lyricsSynced && (
                  <div data-lyrics-synced="" className="flex flex-col gap-2 rounded-ps-md bg-ps-s1 p-3 inset-ring inset-ring-ps-line">
                    <p className="flex items-center gap-1.5 text-ps-sm text-ps-mut">
                      <Sparkles size={14} aria-hidden="true" className="shrink-0" />
                      Versão sincronizada disponível: a letra rola sozinha no palco.
                    </p>
                    {firstSung != null && (
                      <>
                        <div className="flex flex-wrap items-end gap-2">
                          <TextField
                            label="1ª frase em" className="w-40 max-w-full" inputMode="decimal" autoComplete="off"
                            value={timeDraft ?? formatTimeInput(firstSung)}
                            onChange={(e) => { setTimeDraft(e.target.value); setShiftMsg(null); }}
                            onBlur={commitTimeDraft}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitTimeDraft(); } }}
                          />
                          <Button data-nudge="back" disabled={!canNudgeBack} onClick={nudgeBack}>{'\u22120,5 s'}</Button>
                          <Button data-nudge="forward" onClick={() => shiftSynced(NUDGE_S)}>+0,5 s</Button>
                        </div>
                        {/* A região fica sempre aqui (vazia sem frase), pro leitor de tela anunciar quando a frase
                            entra (revisão da cifra, M9b); vazia, o empty:-mt-2 desfaz o vão do gap-2. */}
                        <p role="status" className="text-ps-sm font-semibold leading-snug text-pretty text-ps-alert empty:-mt-2">{shiftMsg}</p>
                        <p className="text-ps-sm leading-snug text-pretty text-ps-mut">
                          Letra adiantada ou atrasada? Aqui fica o tempo da 1ª linha da letra: veja no TEMPO do palco quando a voz canta essa linha e escreva aqui.
                        </p>
                      </>
                    )}
                  </div>
                )}
                <TextArea
                  label="Letra" hideLabel rows={12} value={lyrics} onChange={(e) => setLyrics(e.target.value)}
                  placeholder="A letra aparece aqui depois da busca, ou cole e edite aqui."
                />
              </>
            ) : (
              <>
                {/* "Procurar a cifra" (v1.4.31): a busca abre no navegador do sistema; o app não copia nada. */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Button icon={<Search size={16} />} onClick={() => openExternalUrl(chordSearchUrl({ name: song.name, artist }))}>
                    Procurar a cifra
                  </Button>
                  <p className="min-w-48 flex-1 text-ps-sm leading-snug text-pretty text-ps-mut">Abra a cifra, escolha o tom, copie e cole aqui.</p>
                </div>
                <p className="text-ps-sm text-ps-mut">
                  Cole a cifra (acordes em cima da letra). Dica: copie do Cifra Club e cole aqui, os espaços ficam como estão.
                </p>
                <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
                  {/* Desligado com a cifra vazia: sem texto, não escreve "Tom: X" sozinho (revisão da cifra, M8). */}
                  <Select
                    label="A cifra está em" className="w-40 max-w-full" value={sheetKey} disabled={!hasChords}
                    aria-describedby={stageKey ? `${sheetKeyHelpId} ${stageKeyId}` : sheetKeyHelpId}
                    onChange={(e) => { if (e.target.value) setChords(setChordSheetKey(chords, e.target.value)); }}
                  >
                    {!sheetKey && <option value="" disabled>Escolha o tom</option>}
                    {CHORD_SHEET_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
                  </Select>
                  <div className="flex min-w-48 flex-1 flex-col gap-1 pb-2.5">
                    {stageKey && <p id={stageKeyId} className="text-ps-sm font-bold leading-snug text-ps-bone">O palco toca em {stageKey}.</p>}
                    <p id={sheetKeyHelpId} className="text-ps-sm leading-snug text-pretty text-ps-mut">
                      Cole a cifra no tom em que ela está; o app muda pro tom que o palco toca.
                    </p>
                  </div>
                </div>
                <TextArea
                  label="Cifra" hideLabel rows={12} value={chords} onChange={(e) => setChords(e.target.value)} wrap="off"
                  placeholder={'E              B\nGrande é o Senhor\nC#m       A\ne mui digno de louvor'}
                  textareaClassName="whitespace-pre" style={{ fontFamily: 'var(--font-ps-mono)' }}
                />
              </>
            )}
          </TabPanel>
        </div>
      </div>
    </StageDialog>
  );
}
