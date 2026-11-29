import { get, set, del, keys } from 'idb-keyval';
import { type CloudSong } from './supabase';
import type { TimeSignatureType } from './AudioAnalyzer';
import { preciseBpm, sanitizeTimeSignature } from './cloudBpm';

import { type Marker } from '../types';

const SONGS_LIST_KEY = 'playback-studio:songs-list';
const SONG_CACHE_PREFIX = 'playback-studio:song:';

// Chave do índice da música (metadados leves) e chave de cada stem.
// IMPORTANTE: cada stem fica numa chave própria. Guardar os 24 stems (240MB+)
// num único registro estourava o limite de structured-clone/quota num write só;
// o erro era engolido e a música era marcada como offline sem ter cacheado de
// fato (vinha vazia ao abrir). Por stem, cada write é pequeno e verificável.
const indexKey = (songId: string) => `${SONG_CACHE_PREFIX}${songId}`;
const stemKey = (songId: string, i: number) => `${SONG_CACHE_PREFIX}${songId}:stem:${i}`;
// O baixar pela metade (v1.4.27, item 3): fora do prefixo das músicas, pra lista do que está no
// aparelho (getCachedSongIds) nunca contar uma música que ainda não terminou.
const PARTIAL_PREFIX = 'playback-studio:song-partial:';
const partialKey = (songId: string) => `${PARTIAL_PREFIX}${songId}`;
/** Parcial com mais de 7 dias sai quando a Biblioteca abre (sweepOldPartialSongs). */
export const PARTIAL_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// As músicas baixando agora nesta aba (v1.4.27-fix, item 8, revisão do baixar M4): a limpeza dos 7
// dias não mexe nelas, nem a que já tinha lido o parcial velho antes de o IMPORTAR começar.
const downloadingNow = new Map<string, number>();

/**
 * Marca a música como baixando agora (o downloadSongToDevice chama no começo, antes de qualquer
 * espera) e devolve quem tira a marca (no fim, também na falha e no Cancelar).
 */
export function holdPartialSong(songId: string): () => void {
    downloadingNow.set(songId, (downloadingNow.get(songId) ?? 0) + 1);
    let held = true;
    return () => {
        if (!held) return;
        held = false;
        const left = (downloadingNow.get(songId) ?? 1) - 1;
        if (left > 0) downloadingNow.set(songId, left);
        else downloadingNow.delete(songId);
    };
}

// Formato novo: índice leve + N chaves de stem.
interface CachedSongIndex {
    songId: string;
    song: CloudSong;
    stemNames: string[];
    coverBlob: Blob | null;
}

/**
 * O baixar pela metade de uma música (v1.4.27, item 3): as faixas na ordem do fetchStems (a id da
 * faixa na nuvem e o nome do arquivo) e a data em que este baixar começou. Cada faixa que chega já
 * fica na chave dela (`stemKey`, a mesma do índice); o índice só é gravado no fim, com todas.
 */
export interface PartialSong {
    songId: string;
    stems: { id: string; name: string }[];
    savedAt: number;
}

// Formato antigo (compat de leitura): tudo num registro só.
interface LegacyCachedSongData {
    songId: string;
    song: CloudSong;
    files: { name: string; blob: Blob }[];
    coverBlob: Blob | null;
}

// Save songs list to cache
export async function cacheSongsList(songs: CloudSong[]): Promise<void> {
    try {
        await set(SONGS_LIST_KEY, songs);
    } catch (e) {
        console.error('Failed to cache songs list:', e);
    }
}

// Get songs list from cache
export async function getCachedSongsList(): Promise<CloudSong[]> {
    try {
        const list = await get<CloudSong[]>(SONGS_LIST_KEY);
        return list || [];
    } catch (e) {
        console.error('Failed to retrieve cached songs list:', e);
        return [];
    }
}

// Converte um blob de capa em data: URL. Diferente de URL.createObjectURL
// (blob:), o data: URL é DURÁVEL: sobrevive ao restart do app, funciona offline
// e sob file:// (desktop). Persistir um blob: na meta do repertório deixava a
// capa quebrada ao reabrir — no desktop o blob morto virava ERR_FILE_NOT_FOUND.
// Capas definidas pelo usuário já usam readAsDataURL (App.tsx); aqui seguimos o
// mesmo padrão pras capas vindas do cache offline.
function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

// Download cover image as a blob
async function downloadCoverAsBlob(url: string): Promise<Blob | null> {
    try {
        const res = await fetch(url);
        if (!res.ok) return null;
        return await res.blob();
    } catch (e) {
        console.warn('Failed to download cover image, caching without cover:', e);
        return null;
    }
}

// Pede armazenamento PERSISTENTE: quota maior e dados não-evictáveis pelo
// navegador/Electron. Crucial pra multitracks grandes (centenas de MB).
async function requestPersistentStorage(): Promise<void> {
    try {
        if (navigator.storage && typeof navigator.storage.persist === 'function') {
            const already = await navigator.storage.persisted?.();
            if (!already) await navigator.storage.persist();
        }
    } catch { /* opcional: segue sem persistência garantida */ }
}

// Apaga TODAS as chaves de uma música (índice + stems), nos dois formatos, e o baixar pela metade dela.
export async function removeCachedSong(songId: string): Promise<void> {
    try {
        const allKeys = await keys();
        const idx = indexKey(songId);
        const stemPrefix = `${idx}:stem:`;
        const partial = partialKey(songId);
        const toDelete = allKeys.filter(
            (k): k is string => typeof k === 'string' && (k === idx || k === partial || k.startsWith(stemPrefix))
        );
        await Promise.all(toDelete.map((k) => del(k)));
        console.log(`Cached song ${songId} removed (${toDelete.length} chaves).`);
    } catch (e) {
        console.error(`Failed to delete cached song ${songId}:`, e);
    }
}

// Confere que o índice e TODOS os stems existem e têm conteúdo (size > 0).
async function verifyCached(songId: string, expectedStems: number): Promise<boolean> {
    const idx = await get<CachedSongIndex>(indexKey(songId));
    if (!idx) return false;
    for (let i = 0; i < expectedStems; i++) {
        const blob = await get<Blob>(stemKey(songId, i));
        if (!blob || (blob instanceof Blob && blob.size === 0)) return false;
    }
    return true;
}

// As chaves das faixas de uma música, com a posição de cada uma.
async function stemKeysOf(songId: string): Promise<{ key: string; index: number }[]> {
    const prefix = `${indexKey(songId)}:stem:`;
    return (await keys())
        .filter((k): k is string => typeof k === 'string' && k.startsWith(prefix))
        .map((key) => ({ key, index: Number(key.slice(prefix.length)) }));
}

/**
 * Começa (ou retoma) o baixar da música no aparelho (v1.4.27, item 3). Devolve as posições que já
 * estão gravadas e servem, com o tamanho de cada uma: a mesma id na mesma posição do registro parcial
 * de antes (de uma falha, de uma recarga ou do app fechado) e o arquivo com conteúdo. As outras
 * faixas da música que estavam no aparelho saem antes de o registro novo ser gravado (nunca fica um
 * registro apontando pra um arquivo de outra faixa); com o índice da música no aparelho, nada sai.
 * Lança se o aparelho não tem onde gravar: quem chama baixa tudo na memória.
 */
export async function beginPartialSong(
    songId: string,
    stems: readonly { id: string; name: string }[],
    now: number = Date.now()
): Promise<Map<number, number>> {
    await requestPersistentStorage();
    const before = await get<PartialSong>(partialKey(songId));
    const reuse = new Map<number, number>();
    for (let i = 0; i < stems.length; i++) {
        if (before?.stems?.[i]?.id !== stems[i].id) continue;
        const blob = await get<Blob>(stemKey(songId, i));
        if (blob instanceof Blob && blob.size > 0) reuse.set(i, blob.size);
    }
    if (!(await get(indexKey(songId)))) {
        const stale = (await stemKeysOf(songId)).filter((s) => !reuse.has(s.index));
        await Promise.all(stale.map((s) => del(s.key)));
    }
    const record: PartialSong = { songId, stems: stems.map((s) => ({ id: s.id, name: s.name })), savedAt: now };
    await set(partialKey(songId), record);
    return reuse;
}

/** Grava a faixa que acabou de chegar na chave dela. Falso: o aparelho não guardou (disco cheio). */
export async function putPartialStem(songId: string, index: number, blob: Blob): Promise<boolean> {
    try {
        await set(stemKey(songId, index), blob);
        return true;
    } catch (e) {
        console.error(`Não deu pra guardar a faixa ${index} de ${songId} no aparelho:`, e);
        return false;
    }
}

/**
 * Lê de volta pra memória uma faixa já gravada (a música que vai abrir da memória porque o aparelho
 * encheu no meio). Os bytes vêm pra memória antes de o parcial sair do aparelho. Nulo: não está lá.
 */
export async function readPartialStem(songId: string, index: number, name: string): Promise<File | null> {
    try {
        const blob = await get<Blob>(stemKey(songId, index));
        if (!(blob instanceof Blob) || blob.size === 0) return null;
        return new File([await blob.arrayBuffer()], name, { type: blob.type || 'audio/wav' });
    } catch (e) {
        console.error(`Não deu pra ler a faixa ${index} de ${songId} no aparelho:`, e);
        return null;
    }
}

/**
 * Fecha o baixar: confere que todas as faixas estão gravadas, grava o índice (com a capa, se veio),
 * confere de novo e tira o registro parcial. Só aí a música conta como no aparelho (tudo ou nada, como
 * antes). Falso: faltou faixa ou o índice não ficou; o índice que não ficou inteiro sai.
 */
export async function finishPartialSong(songId: string, song: CloudSong, stemNames: readonly string[], coverBlob: Blob | null): Promise<boolean> {
    try {
        for (let i = 0; i < stemNames.length; i++) {
            const blob = await get<Blob>(stemKey(songId, i));
            if (!(blob instanceof Blob) || blob.size === 0) return false;
        }
        const index: CachedSongIndex = { songId, song, stemNames: [...stemNames], coverBlob };
        await set(indexKey(songId), index);
        if (!(await verifyCached(songId, stemNames.length))) {
            await del(indexKey(songId)).catch(() => { /* noop */ });
            console.error(`Cache de "${song.name}" incompleto depois de gravar o índice.`);
            return false;
        }
        await del(partialKey(songId)).catch(() => { /* fica pra limpeza dos 7 dias */ });
        console.log(`Song ${song.name} (${songId}) cached offline (${stemNames.length} stems).`);
        return true;
    } catch (e) {
        console.error(`Failed to cache song ${songId}:`, e);
        await del(indexKey(songId)).catch(() => { /* noop */ });
        return false;
    }
}

/**
 * Tira o baixar pela metade da música: as faixas parciais e o registro (o Cancelar da pessoa, a
 * música que abriu da memória e a limpeza dos 7 dias). Com o índice da música no aparelho as faixas
 * são dela: só o registro sai.
 */
export async function dropPartialSong(songId: string): Promise<void> {
    await dropPartial(songId, false);
}

// `sweeping`: a limpeza dos 7 dias, que confere de novo logo antes de apagar (sem espera no meio) se a
// música não começou a baixar nesse intervalo.
async function dropPartial(songId: string, sweeping: boolean): Promise<void> {
    try {
        const cached = await get(indexKey(songId));
        const stems = cached ? [] : await stemKeysOf(songId);
        if (sweeping && downloadingNow.has(songId)) return;
        await Promise.all([...stems.map((s) => del(s.key)), del(partialKey(songId))]);
    } catch (e) {
        console.error(`Não deu pra tirar o baixar pela metade de ${songId}:`, e);
    }
}

/**
 * Parciais com mais de 7 dias (ou estragados) saem do aparelho. A Biblioteca chama ao abrir. A música
 * baixando agora fica de fora, conferida também logo antes de apagar (v1.4.27-fix, item 8).
 */
export async function sweepOldPartialSongs(now: number = Date.now(), maxAgeMs: number = PARTIAL_MAX_AGE_MS): Promise<void> {
    try {
        const partials = (await keys()).filter((k): k is string => typeof k === 'string' && k.startsWith(PARTIAL_PREFIX));
        for (const key of partials) {
            const songId = key.slice(PARTIAL_PREFIX.length);
            if (downloadingNow.has(songId)) continue;
            const record = await get<PartialSong>(key);
            const savedAt = record?.savedAt;
            if (typeof savedAt === 'number' && Number.isFinite(savedAt) && now - savedAt <= maxAgeMs) continue;
            await dropPartial(songId, true);
        }
    } catch (e) {
        console.error('Não deu pra limpar os baixar pela metade antigos:', e);
    }
}

// Atualiza só os metadados (nome, artista, tom, bpm e bpm_exact, capa) do snapshot guardado
// no índice offline quando a música é editada na biblioteca. Sem isso, reabrir
// uma música já baixada mostrava os dados de quando ela foi baixada. Os stems
// não mudam — reescrevemos apenas o índice leve. Se a capa mudou, rebaixa o blob
// durável (mantém o anterior se o download falhar). No-op se não há cache.
export async function updateCachedSongMeta(
    songId: string,
    patch: Partial<CloudSong>
): Promise<void> {
    try {
        const data = await get<CachedSongIndex | LegacyCachedSongData>(indexKey(songId));
        if (!data) return; // música não baixada: nada a sincronizar

        const coverChanged = patch.cover_url !== undefined && patch.cover_url !== data.song.cover_url;
        data.song = { ...data.song, ...patch };

        if (coverChanged && patch.cover_url) {
            const newCover = await downloadCoverAsBlob(patch.cover_url);
            if (newCover) data.coverBlob = newCover;
        }

        await set(indexKey(songId), data);
        console.log(`Cached meta de ${songId} atualizada (offline).`);
    } catch (e) {
        console.error(`Failed to update cached meta for ${songId}:`, e);
    }
}

// A letra salva no editor (v1.4.31, correção antiga do Salvar): quem mostra a lista da Biblioteca
// (o useCloudLibrary) escuta, pra a lista da memória ficar com o que se salvou.
type SongMetaListener = (songId: string, patch: Partial<CloudSong>) => void;
const songMetaListeners = new Set<SongMetaListener>();

/** Escuta a letra salva numa música da Biblioteca; devolve quem para de escutar. */
export function onCachedSongMeta(listener: SongMetaListener): () => void {
    songMetaListeners.add(listener);
    return () => { songMetaListeners.delete(listener); };
}

/**
 * A letra, a sincronizada e a cifra salvas no editor (v1.4.31): vão pro índice da música no aparelho
 * (se ela estiver baixada), pra lista da Biblioteca guardada no aparelho (a que a Biblioteca lê sem
 * internet) e pra lista da memória (quem escuta). Antes só o repertório e o banco recebiam: tirar a
 * música do repertório e abrir de novo pela Biblioteca trazia a letra e a cifra antigas. Nunca joga
 * erro: o aparelho que falha só fica no console.
 */
export async function updateCachedSongLyrics(
    songId: string,
    patch: Pick<CloudSong, 'lyrics' | 'lyrics_synced' | 'chords'>
): Promise<void> {
    await updateCachedSongMeta(songId, patch);
    try {
        const list = await get<CloudSong[]>(SONGS_LIST_KEY);
        if (list?.some((s) => s.id === songId)) {
            await set(SONGS_LIST_KEY, list.map((s) => (s.id === songId ? { ...s, ...patch } : s)));
        }
    } catch (e) {
        console.error(`Failed to update cached songs list for ${songId}:`, e);
    }
    for (const listener of [...songMetaListeners]) listener(songId, patch);
}

// Lê UM stem do cache offline (índice + chave do stem). Usado pelo repertório
// para reaproveitar os bytes já baixados em vez de gravar uma 2ª cópia — gravar
// os stems duas vezes (cache + repertório) estourava a memória da aba no iPhone.
export async function getCachedStem(songId: string, index: number): Promise<File | null> {
    try {
        const data = await get<CachedSongIndex | LegacyCachedSongData>(indexKey(songId));
        if (!data) return null;

        // Formato antigo: blobs embutidos no registro único.
        if ('files' in data && Array.isArray(data.files)) {
            const f = data.files[index];
            return f ? new File([f.blob], f.name, { type: f.blob.type }) : null;
        }

        // Formato novo: 1 chave por stem.
        if ('stemNames' in data && Array.isArray(data.stemNames)) {
            const name = data.stemNames[index];
            if (!name) return null;
            const blob = await get<Blob>(stemKey(songId, index));
            if (!blob || blob.size === 0) return null;
            return new File([blob], name, { type: blob.type });
        }

        return null;
    } catch (e) {
        console.error(`Failed to get cached stem ${songId}#${index}:`, e);
        return null;
    }
}

// Nomes dos stems no cache (na ordem). Usado pelo repertório para carregar a
// música lendo do cache 1 stem por vez, sem segurar todos os blobs na memória.
export async function getCachedStemNames(songId: string): Promise<string[] | null> {
    try {
        const data = await get<CachedSongIndex | LegacyCachedSongData>(indexKey(songId));
        if (!data) return null;
        if ('files' in data && Array.isArray(data.files)) return data.files.map((f) => f.name);
        if ('stemNames' in data && Array.isArray(data.stemNames)) return data.stemNames;
        return null;
    } catch (e) {
        console.error(`Failed to get cached stem names ${songId}:`, e);
        return null;
    }
}

// Check if a song is cached offline (índice presente)
export async function isSongCached(songId: string): Promise<boolean> {
    try {
        const idx = await get<CachedSongIndex>(indexKey(songId));
        return !!idx;
    } catch (e) {
        console.error('Failed to check if song is cached:', e);
        return false;
    }
}

// Retrieve cached song data and convert blobs back to File objects.
// Lê o formato novo (por stem) e o antigo (registro único). Se qualquer stem
// estiver faltando/vazio, limpa o cache corrompido e retorna null (a UI volta a
// tratar a música como NÃO baixada, em vez de abrir um repertório vazio).
export async function getCachedSong(songId: string): Promise<{
    files: File[];
    coverUrl: string | null;
    markers: Marker[] | null;
    originalKey: string | null;
    artist?: string;
    bpm?: number;
    timeSignature: TimeSignatureType | null;
    lyrics?: string | null;
    lyricsSynced?: string | null;
    chords?: string | null;
} | null> {
    try {
        const data = await get<CachedSongIndex | LegacyCachedSongData>(indexKey(songId));
        if (!data) return null;

        let files: File[];

        if ('files' in data && Array.isArray(data.files)) {
            // Formato antigo: blobs embutidos no registro único.
            files = data.files.map((f) => new File([f.blob], f.name, { type: f.blob.type }));
        } else if ('stemNames' in data && Array.isArray(data.stemNames)) {
            // Formato novo: 1 chave por stem.
            const out: File[] = [];
            for (let i = 0; i < data.stemNames.length; i++) {
                const blob = await get<Blob>(stemKey(songId, i));
                if (!blob || blob.size === 0) {
                    await removeCachedSong(songId).catch(() => { /* noop */ });
                    console.error(`Cache de ${songId} corrompido (stem ${i} ausente); limpo.`);
                    return null;
                }
                out.push(new File([blob], data.stemNames[i], { type: blob.type }));
            }
            files = out;
        } else {
            return null;
        }

        if (files.length === 0) {
            await removeCachedSong(songId).catch(() => { /* noop */ });
            return null;
        }

        // Reconstrói a capa como data: URL (durável) quando há blob em cache;
        // senão cai na cover_url remota (https). Nunca um blob: de sessão, que
        // morre ao reabrir o app e quebra a imagem no desktop (file://).
        let coverUrl: string | null = null;
        if (data.coverBlob) {
            coverUrl = await blobToDataUrl(data.coverBlob);
        } else if (data.song.cover_url) {
            coverUrl = data.song.cover_url;
        }

        return {
            files,
            coverUrl,
            markers: data.song.markers || null,
            originalKey: data.song.key || null,
            artist: data.song.artist || undefined,
            // Exato quando o índice tem (baixada depois da migration), senão o inteiro.
            bpm: preciseBpm(data.song),
            timeSignature: sanitizeTimeSignature(data.song.time_signature),
            lyrics: data.song.lyrics ?? null,
            lyricsSynced: data.song.lyrics_synced ?? null,
            chords: data.song.chords ?? null
        };
    } catch (e) {
        console.error(`Failed to get cached song ${songId}:`, e);
        return null;
    }
}

// Get all cached song IDs (só índices; exclui as chaves de stem).
export async function getCachedSongIds(): Promise<Set<string>> {
    try {
        const allKeys = await keys();
        const songKeys = allKeys.filter(
            (k): k is string =>
                typeof k === 'string' &&
                k.startsWith(SONG_CACHE_PREFIX) &&
                !k.includes(':stem:')
        );
        const ids = songKeys.map((k) => k.substring(SONG_CACHE_PREFIX.length));
        return new Set(ids);
    } catch (e) {
        console.error('Failed to list cached song IDs:', e);
        return new Set();
    }
}
