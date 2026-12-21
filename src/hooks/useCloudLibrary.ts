import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchSongs, searchSongs, fetchStems, deleteSongFromCloud, type CloudSong, type CloudStem } from '../lib/supabase';
import { cacheSongsList, getCachedSongsList, isSongCached, removeCachedSong, getCachedSongIds, sweepOldPartialSongs, onCachedSongMeta } from '../lib/offlineCache';
import { useNetworkStatus } from './useNetworkStatus';
import { DeviceStorageError, downloadSongToDevice } from '../lib/libraryDownload';
import { isRetryableStatus, withRetries } from '../lib/stemDownload';
import { useThrottledPhrase } from './useThrottledPhrase';
import { type Marker } from '../types';
import type { TimeSignatureType } from '../lib/AudioAnalyzer';
import { preciseBpm, sanitizeTimeSignature } from '../lib/cloudBpm';

const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');

/** A lista das faixas que falhou repete como as faixas: na rede (status 0), em 408, 429 e 5xx (v1.4.27-fix, item 13). */
const listRetryable = (e: unknown): boolean => {
    const status = (e as { status?: unknown } | null)?.status;
    return typeof status === 'number' && (status === 0 || isRetryableStatus(status));
};

/** As frases do baixar, na linha da música (inicio-1 I2, Ruling textos-biblioteca): pro usuário,
 *  sem termo técnico, com "multitracks" e o número com vírgula. */
export const LIBRARY_PROGRESS = {
    /** Abrir do aparelho (ABRIR, ou sem internet): Ruling INICIO-residuais, sem "offline" nem "Erro:". */
    offline: 'Abrindo do aparelho...',
    offlineMissing: 'Essa música não está no aparelho. Conecte à internet pra baixar.',
    fetching: 'Buscando as multitracks...',
    empty: 'Nenhuma multitrack encontrada.',
    downloading: (bytes: number, done: number, total: number) => `Baixando as multitracks: ${mb(bytes)} MB (${done} de ${total})`,
    saving: 'Guardando no aparelho...',
    /** A música abriu, mas o aparelho não guardou (pouco espaço, disco cheio ou a gravação que falha):
     *  diz a consequência, sem afirmar a causa (junção da v1.4.26). Em âmbar, na janela. */
    notKept: 'A música abriu, mas não ficou guardada neste aparelho: sem internet, ela não abre pela Biblioteca.',
    cancelled: 'Cancelado.',
    /** Falha no meio (a rede, o servidor): diz o que dá pra fazer, sem prometer a causa. */
    failed: 'Não deu pra baixar a música. Confira a internet e tente de novo.',
    /** Sem espaço: vira frase na janela da Biblioteca (inicio-1 M2), não o aviso do navegador. */
    lowSpace: 'Espaço em disco insuficiente. Por favor, libere pelo menos 150MB no dispositivo.',
    /** No celular e no iPad sem a trava de tela (ou com o pedido recusado), embaixo do andamento (v1.4.27, item 4). */
    keepAwake: 'Deixe a tela acesa até terminar.',
    /** O motor decodificando a música baixada, antes do ADICIONADA (v1.4.27, item 6). */
    preparing: (done: number, total: number) => `Preparando as multitracks (${done} de ${total})...`,
    /** A música baixou mas não abriu no palco (revisão da v1.4.26, M1): no alto da janela, e o IMPORTAR (ou o ABRIR) volta. */
    notOpened: 'A música não abriu neste aparelho. Tente de novo.',
} as const;

/** `notice`: a música abriu, mas com uma frase pra janela mostrar (não ficou guardada no aparelho). */
export type CloudDownload = { files: File[], coverUrl: string | null, markers: Marker[] | null, originalKey: string | null, artist?: string, bpm?: number, timeSignature: TimeSignatureType | null, lyrics?: string | null, lyricsSynced?: string | null, chords?: string | null, cachedSourceId?: string, notice?: string };
/** O baixar que não entregou a música (nem começou, ou parou sem a pessoa pedir), com a frase pra
 *  janela mostrar (inicio-residuais-2): antes ela ia pro andamento e sumia junto com a linha baixando.
 *  Cancelar devolve nulo, sem frase: foi a pessoa que pediu. */
export type CloudDownloadRefused = { refused: string };

// O catálogo da plataforma nunca é vazio. Lista vazia é sessão vencida ou falha (o fetchSongs
// devolve [] no erro): vale a guardada no aparelho, e ninguém grava por cima dela, senão a
// Biblioteca amanhece vazia na igreja sem internet.
async function songsFromServer(): Promise<{ songs: CloudSong[]; fresh: boolean }> {
    const songs = await fetchSongs();
    return songs.length > 0 ? { songs, fresh: true } : { songs: await getCachedSongsList(), fresh: false };
}

export function useCloudLibrary() {
    const [songs, setSongs] = useState<CloudSong[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [isLoadingList, setIsLoadingList] = useState(false);
    const [downloadingSongId, setDownloadingSongId] = useState<string | null>(null);
    // No máximo 4 trocas por segundo, e a última sempre aparece (v1.4.27, item 5).
    const [downloadProgress, setDownloadProgress] = useThrottledPhrase('');
    const [deletingSongId, setDeletingSongId] = useState<string | null>(null);
    const [cachedSongIds, setCachedSongIds] = useState<Set<string>>(new Set());
    const isOnline = useNetworkStatus();

    const abortControllersRef = useRef<Record<string, AbortController>>({});

    const cancelDownload = useCallback((songId: string) => {
        const controller = abortControllersRef.current[songId];
        if (controller) {
            controller.abort();
            delete abortControllersRef.current[songId];
        }
    }, []);

    // A letra salva no editor (v1.4.31): a lista da memória fica com ela, pra música aberta de novo
    // por aqui voltar com o que se salvou (o índice e a lista guardada o offlineCache já gravou).
    useEffect(() => onCachedSongMeta((songId, patch) => {
        setSongs(prev => (prev.some(s => s.id === songId) ? prev.map(s => (s.id === songId ? { ...s, ...patch } : s)) : prev));
    }), []);

    // Load songs list and cached list
    useEffect(() => {
        loadSongs();
        getCachedSongIds().then(setCachedSongIds);
    }, [isOnline]);

    // Cada leitura da lista ganha um número, e só a mais nova grava (2026-12-21). Antes, a atualização,
    // a busca e a primeira leitura corriam juntas e a resposta que chegava por último vencia, mesmo sendo
    // a mais velha: às vezes a lista voltava antiga, ou com a música que acabou de ser excluída.
    const listSeqRef = useRef(0);
    const searchQueryRef = useRef(searchQuery);
    searchQueryRef.current = searchQuery;

    /** A lista pra uma busca (vazia: todas), da nuvem ou, sem internet, do aparelho. */
    const readList = async (query: string, online: boolean): Promise<{ list: CloudSong[]; save: boolean }> => {
        const q = query.trim().toLowerCase();
        if (!online) {
            const cachedSongs = await getCachedSongsList();
            const list = !q ? cachedSongs : cachedSongs.filter(s =>
                s.name.toLowerCase().includes(q) ||
                (s.artist && s.artist.toLowerCase().includes(q)) ||
                (s.key && s.key.toLowerCase().includes(q))
            );
            return { list, save: false };
        }
        if (q) return { list: await searchSongs(query), save: false };
        const { songs: data, fresh } = await songsFromServer();
        return { list: data, save: fresh };
    };

    /** Lê a lista e grava só se nenhuma leitura (nem exclusão) mais nova começou no meio. */
    const showList = async (query: string, online: boolean) => {
        const seq = ++listSeqRef.current;
        setIsLoadingList(true);
        try {
            let result: { list: CloudSong[]; save: boolean };
            try {
                result = await readList(query, online);
            } catch (e) {
                console.error('Failed to load songs from cloud, reading offline cache...', e);
                // Sem a busca (o servidor não respondeu), a lista do aparelho; com ela, fica a que está na tela.
                if (query.trim()) return;
                result = { list: await getCachedSongsList(), save: false };
            }
            if (seq !== listSeqRef.current) return;
            setSongs(result.list);
            if (result.save) await cacheSongsList(result.list);
        } finally {
            if (seq === listSeqRef.current) setIsLoadingList(false);
        }
    };

    // Atualizar respeita a busca digitada (antes trocava o resultado da busca pela lista toda).
    const loadSongs = () => showList(searchQueryRef.current, isOnline);

    // Busca com espera de 300 ms. A primeira leitura (efeito acima) já mostra a lista toda.
    const firstSearchRef = useRef(true);
    useEffect(() => {
        if (firstSearchRef.current) { firstSearchRef.current = false; return; }
        const timer = setTimeout(() => { void showList(searchQuery, isOnline); }, 300);
        return () => clearTimeout(timer);
    }, [searchQuery, isOnline]);

    // Download a song (or load from local cache if offline/cached)
    const downloadSong = useCallback(async (songId: string): Promise<CloudDownload | CloudDownloadRefused | null> => {
        setDownloadingSongId(songId);

        // Check cache first
        const isCached = cachedSongIds.has(songId);
        if (!isOnline || isCached) {
            setDownloadProgress(LIBRARY_PROGRESS.offline);
            try {
                // Música no cache: NÃO carrega os blobs na memória aqui. Devolve só
                // a meta + cachedSourceId; o engine decodifica lendo do cache 1 stem
                // por vez (sem segurar todos os blobs + buffers = OOM no iPhone).
                if (await isSongCached(songId)) {
                    const s = songs.find(x => x.id === songId);
                    setDownloadProgress('');
                    setDownloadingSongId(null);
                    return {
                        files: [],
                        cachedSourceId: songId,
                        coverUrl: s?.cover_url ?? null,
                        markers: s?.markers ?? null,
                        originalKey: s?.key ?? null,
                        artist: s?.artist ?? undefined,
                        bpm: s ? preciseBpm(s) : undefined,
                        timeSignature: sanitizeTimeSignature(s?.time_signature),
                        lyrics: s?.lyrics ?? null,
                        lyricsSynced: s?.lyrics_synced ?? null,
                        chords: s?.chords ?? null
                    };
                }
                if (!isOnline) {
                    throw new Error('Música não encontrada no cache offline.');
                }
            } catch (e) {
                console.error('Failed to retrieve cached song:', e);
                if (!isOnline) {
                    // A música não abre do aparelho: a linha deixa de oferecer ABRIR (só repetiria a
                    // frase) e fica no OFFLINE desligado, com a dica de conectar (junção da v1.4.26).
                    setCachedSongIds(prev => {
                        if (!prev.has(songId)) return prev;
                        const next = new Set(prev);
                        next.delete(songId);
                        return next;
                    });
                    setDownloadProgress(LIBRARY_PROGRESS.offlineMissing);
                    setDownloadingSongId(null);
                    return { refused: LIBRARY_PROGRESS.offlineMissing };
                }
            }
        }

        // Check storage quota
        if (isOnline && !isCached && navigator.storage && navigator.storage.estimate) {
            try {
                const estimate = await navigator.storage.estimate();
                const usage = estimate.usage || 0;
                const quota = estimate.quota || 0;
                const freeSpace = quota - usage;
                const MIN_FREE_SPACE = 150 * 1024 * 1024; // 150 MB
                if (freeSpace < MIN_FREE_SPACE) {
                    setDownloadingSongId(null);
                    return { refused: LIBRARY_PROGRESS.lowSpace };
                }
            } catch (err) {
                console.warn('Failed to estimate storage:', err);
            }
        }

        // Initialize AbortController
        const controller = new AbortController();
        abortControllersRef.current[songId] = controller;

        setDownloadProgress(LIBRARY_PROGRESS.fetching);
        try {
            // A lista que falha pela rede repete como as faixas (2 s e 5 s); se continuar falhando, cai no
            // catch com a frase de que não deu pra baixar. "Nenhuma multitrack" só com a lista vazia de verdade.
            const stems: CloudStem[] = await withRetries(() => fetchStems(songId), { retryable: listRetryable, signal: controller.signal });
            if (stems.length === 0) {
                setDownloadProgress(LIBRARY_PROGRESS.empty);
                setDownloadingSongId(null);
                return { refused: LIBRARY_PROGRESS.empty };
            }

            // A música da lista: o índice do aparelho precisa dela (e a capa vem dela).
            const song = songs.find(s => s.id === songId);
            const coverUrl = song?.cover_url || null;

            // Fila contínua de até 4 (item 1), cada faixa com o prazo e as novas tentativas (item 2) e
            // gravada no aparelho assim que chega (item 3, downloadSongToDevice). O índice, que faz a
            // música contar como OFFLINE, só entra com todas gravadas e conferidas: antes o erro era
            // engolido e a música virava "offline" falsa e abria vazia depois.
            const saved = await downloadSongToDevice({
                songId,
                song,
                stems,
                signal: controller.signal,
                onProgress: ({ bytes, done, total }) => setDownloadProgress(LIBRARY_PROGRESS.downloading(bytes, done, total)),
                onSaving: () => setDownloadProgress(LIBRARY_PROGRESS.saving),
            });
            const cachedOk = saved.kind === 'device';
            if (cachedOk) setCachedSongIds(prev => new Set(prev).add(songId));
            // Não ficou no aparelho (a quota, o disco cheio ou a gravação que falha): a música ainda
            // abre agora, da memória; a frase vai junto com ela, pra janela (a linha baixando sai já).
            const notice = !cachedOk && song ? LIBRARY_PROGRESS.notKept : undefined;

            setDownloadProgress('');
            setDownloadingSongId(null);

            const markers = song?.markers || null;
            const originalKey = song?.key || null;
            const artist = song?.artist || undefined;
            // BPM exato (com decimais) quando a nuvem tem; senão o inteiro.
            const bpm = song ? preciseBpm(song) : undefined;
            const timeSignature = sanitizeTimeSignature(song?.time_signature);
            const lyrics = song?.lyrics ?? null;
            const lyricsSynced = song?.lyrics_synced ?? null;
            const chords = song?.chords ?? null;

            // No aparelho? Então NÃO devolve as faixas na memória: o engine lê do aparelho 1 por vez
            // (cachedSourceId). Segurar todas + os buffers decodificados estourava a aba no iPhone.
            if (saved.kind === 'device') {
                return { files: [], cachedSourceId: songId, coverUrl, markers, originalKey, artist, bpm, timeSignature, lyrics, lyricsSynced, chords };
            }

            // Não ficou guardada no aparelho: cai no carregamento em memória.
            return { files: saved.files, coverUrl, markers, originalKey, artist, bpm, timeSignature, lyrics, lyricsSynced, chords, notice };
        } catch (e) {
            const err = e as Error;
            console.error('Error downloading song:', err);
            setDownloadingSongId(null);
            if (err.name === 'AbortError') {
                setDownloadProgress(LIBRARY_PROGRESS.cancelled);
                return null;
            }
            // O aparelho que falhou no meio (a faixa gravada que não voltou) não é a internet (v1.4.27-fix, item 9).
            const refused = err instanceof DeviceStorageError ? LIBRARY_PROGRESS.notOpened : LIBRARY_PROGRESS.failed;
            setDownloadProgress(refused);
            return { refused };
        } finally {
            delete abortControllersRef.current[songId];
        }
    }, [songs, isOnline, cachedSongIds, setDownloadProgress]);

    // O baixar pela metade com mais de 7 dias sai do aparelho (item 3): a Biblioteca chama ao abrir.
    const sweepOldPartials = useCallback(() => { void sweepOldPartialSongs(); }, []);

    // `scope`: 'cloud' exclui da nuvem (com internet, só o admin consegue) e do aparelho; 'device'
    // tira só deste aparelho, e com internet a música continua na lista (inicio-1 M5).
    const removeSong = useCallback(async (songId: string, scope: 'cloud' | 'device' = 'cloud') => {
        setDeletingSongId(songId);
        const fromCloud = isOnline && scope === 'cloud';

        let success = false;
        if (fromCloud) {
            // Online: delete from database (if allowed/admin)
            success = await deleteSongFromCloud(songId);
        } else {
            // Offline, ou só deste aparelho: only delete from local cache
            success = true;
        }

        if (success) {
            // Uma leitura da lista que começou antes da exclusão não grava mais: traria a música de volta.
            listSeqRef.current += 1;
            setIsLoadingList(false);
            // Always clean up local offline cache
            await removeCachedSong(songId);
            setCachedSongIds(prev => {
                const next = new Set(prev);
                next.delete(songId);
                return next;
            });

            // Update current list state (só deste aparelho com internet: continua na lista da nuvem)
            if (fromCloud) {
                setSongs(prev => prev.filter(s => s.id !== songId));
            } else if (!isOnline) {
                const cachedSongs = await getCachedSongsList();
                setSongs(cachedSongs.filter(s => s.id !== songId));
                await cacheSongsList(cachedSongs.filter(s => s.id !== songId));
            }
        }
        setDeletingSongId(null);
        return success;
    }, [isOnline]);

    return {
        songs,
        searchQuery,
        setSearchQuery,
        isLoadingList,
        downloadingSongId,
        downloadProgress,
        deletingSongId,
        downloadSong,
        refreshSongs: loadSongs,
        removeSong,
        cancelDownload,
        sweepOldPartials,
        cachedSongIds,
        isOnline
    };
}
