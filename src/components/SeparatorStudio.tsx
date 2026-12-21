// O Separador: o fluxo em volta da tela da separação (plano de 2026-12-20). A lista, as opções, o
// andamento e a tela dela (SeparationStudio), com as regras do plano por fora: a cota do mês, a tela de
// limite do Livre, os Planos, o anúncio do fim e o tour. A música separada abre sempre na tela dela, em
// qualquer tamanho e nos dois palcos; pro Multitracks ela só vai quando a pessoa manda (`stage`, do App).
import { memo, useEffect, useRef, useState } from 'react';
import { forgetUnsaved, unsavedSeparation, type SaveSeparation } from '../hooks/separation/useSeparationSave';
import { useLivre } from '../hooks/useLivre';
import { usePlansWhenQuiet } from '../hooks/usePlansWhenQuiet';
import { useSeparationLibrary, type SavedSeparation } from '../hooks/useSeparationLibrary';
import type { SeparationSource } from '../hooks/useSeparationSession';
import { apiUrl } from '../lib/api';
import { isQuiet, separationIsThisMonth, separationKey, type EngineBusy } from '../lib/livreRules';
import { ALL_STEM_COUNTS, canDownloadStems, canUseBpmDetection, canUseVoiceGuide, planTier, separationStemOptions, type StemCount } from '../lib/plans';
import { uploadToR2 } from '../lib/r2';
import { followSeparation } from '../lib/separation/followSeparation';
import { dropSepPrefs } from '../lib/separation/sepPrefs';
import { stemFileType } from '../lib/separation/stemFiles';
import { separatedName, trackColor } from '../lib/separation/tracks';
import { fetchMonthlyQuota, formatDateBR } from '../lib/separationUsage';
import { getAuthHeaders } from '../lib/supabase';
import { GuidedTour, type TourStep } from './GuidedTour';
import { AdSlot } from './livre/AdSlot';
import { LimitGate } from './livre/LimitGate';
import { PricingModal } from './PricingModal';
import { SeparationStudio } from './separation/studio/SeparationStudio';
import type { BlockedFeature, StageLink, StudioPlan } from './separation/studio/contracts';
import { HOME_COPY, PROGRESS_COPY } from './separator/separatorCopy';
import { SeparatorHome } from './separator/SeparatorHome';
import { SeparatorOptions } from './separator/SeparatorOptions';
import { SeparatorProgress } from './separator/SeparatorProgress';
import { Notice } from './ui';

const SEP_TOUR_STEPS: TourStep[] = [
  { title: 'Separação de Faixas', body: 'Aqui você transforma qualquer música em faixas separadas (vocal, bateria, baixo, instrumentos) usando IA. Veja como funciona.' },
  { target: 'sep-upload', title: '1. Carregue a música', body: 'Envie um arquivo de áudio (MP3, WAV ou AAC) do seu computador. É o ponto de partida.' },
  { title: '2. Escolha as faixas', body: 'Depois de enviar, você escolhe em quantas faixas separar: 2, 4 ou 6. Quanto mais faixas, mais controle sobre cada instrumento.' },
  { title: '3. Processa na nuvem', body: 'A IA separa a música em alguns minutos e ela abre na tela da Separação, com cada instrumento na sua faixa.' },
  { target: 'sep-biblioteca', title: '4. Suas separações', body: 'Tudo que você separa fica salvo aqui. Reabra quando quiser. Pra tocar no culto, use LEVAR PRO MULTITRACKS.' },
  { title: 'Pronto!', body: 'Carregue uma música e experimente. A separação é o atalho pra ter qualquer faixa pronta pro domingo.' },
];

/** Onde a pessoa está no Separador. */
type Screen =
  | { at: 'lista' }
  | { at: 'opcoes'; file: File }
  | { at: 'andamento' }
  | { at: 'tela'; source: SeparationSource; justSeparated: boolean };

interface SeparatorStudioProps {
  onClose: () => void;
  // O motor do palco (App), que continua tocando com o Separador aberto. A tela de limite e o
  // anúncio do Livre só aparecem com ele parado também (Ruling R12).
  stageBusy: EngineBusy;
  // A conta, o plano e o papel lidos no App, que só passa do carregando com eles: o Separador
  // nunca decide o Livre (nem quem paga, nem o admin) com o plano ainda carregando.
  userId: string | null;
  userPlan: string;
  isAdmin: boolean;
  // A ligação com o Multitracks (useStageLink, no App): a tela da separação leva, atualiza e abre por ela.
  stage: StageLink | null;
}

// memo: com a VS tocando, o App desenha de novo a cada quadro; aqui só quando algo daqui muda.
export const SeparatorStudio = memo(function SeparatorStudio({ onClose, stageBusy, userId, userPlan, isAdmin, stage }: SeparatorStudioProps) {
  const { separations, saveSeparation, deleteSeparation, isLoading: isLibLoading } = useSeparationLibrary();
  const [screen, setScreen] = useState<Screen>({ at: 'lista' });
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  // Frase de erro no topo da lista (hoje era um alert): falha no processamento, arquivo que não é áudio.
  const [homeNotice, setHomeNotice] = useState<string | null>(null);
  const [isPricingOpen, setIsPricingOpen] = useState(false);

  // Tutorial da separação na primeira vez que a tela abre.
  const [showSepTour, setShowSepTour] = useState(false);
  useEffect(() => {
    if (localStorage.getItem('sep_tour_seen')) return;
    const t = setTimeout(() => setShowSepTour(true), 500);
    return () => clearTimeout(t);
  }, []);
  const closeSepTour = () => {
    setShowSepTour(false);
    localStorage.setItem('sep_tour_seen', '1');
  };

  // Livre (Parte 3): a instância do Separador (a tela de limite do App não aparece com ele aberto).
  // O motor que conta é o da tela da separação junto com o do palco atrás, que segue tocando (Ruling
  // R12). Os minutos do Ao Vivo correm só na instância do App.
  const [isPlaying, setIsPlaying] = useState(false);
  const busy: EngineBusy = { isPlaying: isPlaying || stageBusy.isPlaying, isCountingIn: stageBusy.isCountingIn };
  const quiet = isQuiet(busy);
  const livre = useLivre({ userId, plan: userPlan, isAdmin, busy, liveActive: false, onLiveExpired: () => {} });
  const isLivre = livre.isLivre;
  // Recurso pago no Livre com a música tocando (a daqui ou a do palco atrás): os Planos esperam ela
  // parar e, abertos tocando, não mostram o desconto (Ruling pads-tocando).
  const openPlans = usePlansWhenQuiet(isLivre, quiet, () => setIsPricingOpen(true));
  const hidePlansOffer = isLivre && !quiet;

  // ── O que o plano libera na tela da separação, e pra onde vai o que ele não libera ──
  const plan: StudioPlan = {
    download: isAdmin || canDownloadStems(userPlan),
    // Publicar na nuvem (songs/stems + WAVs no R2) é recurso pago. Livre usa só a biblioteca do aparelho.
    cloud: isAdmin || planTier(userPlan) !== 'free',
    voiceGuide: isAdmin || canUseVoiceGuide(userPlan),
    bpmDetection: isAdmin || canUseBpmDetection(userPlan),
  };
  const onBlocked = (feature: BlockedFeature) => {
    // Baixar e salvar na nuvem: no Livre a tela de limite (aparece com a música parada); quem paga
    // abre os Planos como sempre. Voz guia e detectar o BPM: os Planos, que no Livre esperam parar.
    if (feature !== 'download' && feature !== 'cloud') openPlans();
    else if (isLivre) livre.requestLimit('download');
    else setIsPricingOpen(true);
  };

  // ── Entrar e sair da tela da separação ──
  const openStudio = (source: SeparationSource, justSeparated: boolean) => {
    setHomeNotice(null);
    setIsPlaying(false);
    setScreen({ at: 'tela', source, justSeparated });
  };
  const backToList = () => {
    setIsPlaying(false);
    setScreen({ at: 'lista' });
  };
  const openSaved = (sep: SavedSeparation) => {
    // Livre: a separação do mês sempre abre, sem contar. A de um mês anterior conta nas 3 músicas
    // do mês; com o mês cheio ela não abre e a tela de limite aparece (com a música parada).
    if (isLivre) {
      const freeThisMonth = separationIsThisMonth(sep.createdAt, new Date());
      if (!livre.canOpenSong(separationKey(sep.id), { freeThisMonth })) { livre.requestLimit('stage-songs'); return; }
      livre.noteSongOpened(separationKey(sep.id), { freeThisMonth });
    }
    // Saiu dela agora mesmo, ou sem internet: o que ainda não chegou na biblioteca abre como ficou.
    openStudio(unsavedSeparation(sep.id) ?? sep, false);
  };

  // A que foi excluída não volta: um click que termina de subir depois de a tela dela fechar ainda
  // pede pra gravar (`late`, na sessão).
  const removed = useRef(new Set<string>());
  const saveOpened: SaveSeparation = async (data) => (data.id && removed.current.has(data.id) ? null : saveSeparation(data));
  const removeSaved = async (id: string) => {
    const gone = await deleteSeparation(id);
    setHomeNotice(gone ? null : HOME_COPY.deleteError);
    if (!gone) return;
    removed.current.add(id);
    forgetUnsaved(id);
    // O compasso, o ajuste fino e o que mais ela guardava no aparelho saem junto.
    dropSepPrefs(id);
  };

  // Livre sem separação no mês (pelo contador lido antes ou pelo 402 do servidor): a tela de limite
  // no lugar do alert, que aparece com a música parada, e a lista volta. Quem paga segue com o aviso
  // da data e os Planos (Ruling R11).
  const showLivreSeparationLimit = () => {
    livre.requestLimit('separations');
    setScreen({ at: 'lista' });
  };

  const processAudio = async (audioFile: File, stemCount: StemCount) => {
    setProgress(0);
    setProgressMsg(PROGRESS_COPY.steps.start);
    setScreen({ at: 'andamento' });
    // ── Cota do mês (lida do banco, a mesma que o servidor usa) ──
    // Só evita subir o arquivo à toa: quem decide de verdade é o servidor (402).
    // Se não der pra ler o contador, segue e deixa o servidor responder.
    // O limite soma o extra do mês dado pelo admin (o servidor soma igual); lido junto
    // com o contador e com teto de 4 s, nunca atrasa a separação. Sem o extra (erro, SQL
    // que não rodou ou leitura lenta), vale o do plano.
    if (!isAdmin) {
      const { usage, limit: maxLimit } = await fetchMonthlyQuota(userPlan);
      if (usage && usage.used >= maxLimit) {
        if (isLivre) { showLivreSeparationLimit(); return; }
        alert(`Você já usou as ${maxLimit} separações deste mês. O contador volta a zero em ${formatDateBR(usage.resetsAt)}.`);
        setIsPricingOpen(true);
        setScreen({ at: 'lista' });
        return;
      }
    }

    try {
      // 1. O Cloudflare tem upload muito mais rápido
      setProgressMsg(PROGRESS_COPY.steps.upload);
      const uploadRes = await uploadToR2('temp', `${Date.now()}_${audioFile.name}`, audioFile);
      if (uploadRes.error) throw new Error(uploadRes.error);
      const publicUrl = uploadRes.url!;
      setProgress(10);

      // 2. Chamar IA
      setProgressMsg(PROGRESS_COPY.steps.separating);
      const res = await fetch(apiUrl('/api/separate-audio'), {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ audioUrl: publicUrl, stemCount })
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 402) {
          if (isLivre) { showLivreSeparationLimit(); return; }
          setIsPricingOpen(true);
          throw new Error(errBody.error || 'Você chegou no limite de separações deste mês.');
        }
        if (res.status === 401) throw new Error('Sessão expirada. Faça login novamente.');
        throw new Error(errBody.error || PROGRESS_COPY.startError);
      }
      const { prediction } = await res.json();
      setProgress(30);

      // 3. Consulta até terminar (o servidor fala com o motor: Replicate ou MVSEP). A queda de internet no
      // meio não perde a separação: a tela avisa e continua perguntando.
      const finalOutput = await followSeparation(prediction.status, {
        ask: async () => fetch(apiUrl(`/api/check-separation?predictionId=${prediction.id}`), { headers: await getAuthHeaders() }),
        onAsk: (lost) => {
          if (lost) { setProgressMsg(PROGRESS_COPY.steps.lost); return; }
          setProgressMsg(PROGRESS_COPY.steps.waiting);
          setProgress(p => Math.min(85, p + 2));
        },
        errors: { engine: PROGRESS_COPY.engineError, lost: PROGRESS_COPY.lostError, slow: PROGRESS_COPY.slowError },
      });

      if (!finalOutput) throw new Error(PROGRESS_COPY.noOutput);
      setProgress(90);

      // As URLs do motor de IA são EFÊMERAS (no Replicate ~1h, na MVSEP poucos dias).
      // Re-hospedamos cada faixa no R2 ANTES de exibir e de gravar, pra a tela da separação e toda
      // gravação depois (click, voz guia, mixer, nome) usarem as permanentes, e não as do motor:
      // senão reabrir mostra as faixas em branco. O upload é server-side (/api/upload-stem-from-url
      // busca a URL e grava no R2): o cliente não segura blob na RAM, seguro p/ memória do iOS.
      setProgress(92);
      const songSlug = `sep_${Date.now()}`;
      const outputs = Object.entries(finalOutput).filter((o): o is [string, string] => typeof o[1] === 'string');
      const stems = await Promise.all(outputs.map(async ([id, url]) => {
        const name = separatedName(id);
        const stem = { id, name, url, color: trackColor({ id, name }) };
        if (!userId || !/^https?:\/\//.test(url)) return stem;
        try {
          const { ext, contentType } = stemFileType(url);
          const key = `stems/${userId}/${songSlug}/${id}_${Date.now()}.${ext}`;
          const copyRes = await fetch(apiUrl('/api/upload-stem-from-url'), {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: JSON.stringify({ sourceUrl: url, key, contentType }),
          });
          if (copyRes.ok) {
            const data = await copyRes.json();
            if (data?.url) return { ...stem, url: data.url as string };
          }
          console.warn('[SepLib] Re-host falhou, mantendo URL temporária:', id, copyRes.status);
        } catch (e) {
          console.warn('[SepLib] Re-host erro:', id, e);
        }
        return stem;
      }));

      setProgress(100);

      // Grava em "Minhas separações" antes de mostrar, com a data dela. A que não gravou abre sem id,
      // e a tela dela tenta de novo sozinha ("Não salvou, tentar de novo").
      const fresh = { songName: audioFile.name.replace(/\.[^/.]+$/, ''), artist: '', bpm: '120', songKey: 'C', createdAt: Date.now(), stems, voiceCues: [] };
      let sepId: string | null = null;
      try {
        sepId = await saveSeparation(fresh);
      } catch (e) {
        console.warn('[SepLib] Auto-save failed:', e);
      }
      // Acabou de separar: é do mês, então abre sem contar nas 3 do Livre, e chama o anúncio do fim.
      openStudio({ ...fresh, id: sepId }, true);
    } catch (e) {
      console.error(e);
      // Volta pra lista com a frase no topo (no lugar do alert de antes).
      setHomeNotice(PROGRESS_COPY.processError(e instanceof Error ? e.message : ''));
      setScreen({ at: 'lista' });
    }
  };

  return (
    <>
      {screen.at === 'lista' && (
        <SeparatorHome
          separations={separations}
          loading={isLibLoading}
          onBack={onClose}
          onPickFile={(file) => { setHomeNotice(null); setScreen({ at: 'opcoes', file }); }}
          onOpen={openSaved}
          onDelete={(id) => { void removeSaved(id); }}
          tour={showSepTour ? <GuidedTour steps={SEP_TOUR_STEPS} onClose={closeSepTour} /> : null}
          notice={homeNotice ? <Notice tone="alert" role="alert">{homeNotice}</Notice> : null}
          onReject={() => setHomeNotice(HOME_COPY.notAudio)}
        />
      )}
      {screen.at === 'opcoes' && (
        // As opções vêm do plano (plans.ts): o Livre separa em 4 ou 6 faixas, quem paga em 2, 4 ou 6.
        // Admin nunca tem a trava do Livre.
        <SeparatorOptions
          options={isAdmin ? ALL_STEM_COUNTS : separationStemOptions(userPlan)}
          onBack={backToList}
          onChoose={(count) => { void processAudio(screen.file, count); }}
        />
      )}
      {screen.at === 'andamento' && <SeparatorProgress title={PROGRESS_COPY.title} subtitle={PROGRESS_COPY.subtitle} percent={progress} detail={progressMsg} />}
      {screen.at === 'tela' && (
        <SeparationStudio
          // Abrir outra é montar de novo: a sessão vive enquanto a tela dela está aberta.
          key={screen.source.id ?? screen.source.createdAt}
          source={screen.source} userId={userId} isAdmin={isAdmin} plan={plan} saveSeparation={saveOpened} stage={stage}
          onBlocked={onBlocked} onBack={backToList} onPlayingChange={setIsPlaying}
          // Anúncio da casa no fim da separação (Parte 3): só no Livre, logo depois de separar e com a
          // música parada (a daqui e a do palco). "Conhecer o Pro" abre os Planos aqui mesmo.
          ad={isLivre && screen.justSeparated
            ? <AdSlot placement="separation-done" userId={userId} isLivre={isLivre} quiet={quiet} justSeparated onCta={() => setIsPricingOpen(true)} />
            : undefined}
        />
      )}
      {/* Um lugar só pra todas as telas: trocar de tela por baixo (a separação que termina) nunca fecha
          nem recomeça os Planos. A tela de limite fica por cima deles, uma por tipo de limite e só com a
          música parada (o useLivre segura o pedido), e "Ver os planos" fecha ela antes de abrir eles. */}
      <PricingModal isOpen={isPricingOpen} onClose={() => setIsPricingOpen(false)} hideOffer={hidePlansOffer} />
      {livre.limit !== null && (
        <LimitGate key={livre.limit} kind={livre.limit} onClose={livre.closeLimit} onSeePlans={() => { livre.closeLimit(); setIsPricingOpen(true); }} />
      )}
    </>
  );
});
