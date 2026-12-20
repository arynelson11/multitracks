const KEYS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Krumhansl-Schmuckler key profiles
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function detectKey(buffer: AudioBuffer): string {
  const sampleRate = buffer.sampleRate;
  const downsample = 8;
  const effSampleRate = sampleRate / downsample;

  // Mix to mono
  const ch0 = buffer.getChannelData(0);
  let mono: Float32Array;
  if (buffer.numberOfChannels >= 2) {
    const ch1 = buffer.getChannelData(1);
    mono = new Float32Array(ch0.length);
    for (let i = 0; i < ch0.length; i++) mono[i] = (ch0[i] + ch1[i]) * 0.5;
  } else {
    mono = new Float32Array(ch0);
  }

  // Downsample and use first 20 seconds
  const maxLen = Math.min(mono.length, Math.floor(sampleRate * 20));
  const downLen = Math.floor(maxLen / downsample);
  const signal = new Float32Array(downLen);
  for (let i = 0; i < downLen; i++) signal[i] = mono[i * downsample];

  // Chromagram via Goertzel algorithm (octaves 2–6)
  const chromagram = new Float32Array(12);
  for (let pc = 0; pc < 12; pc++) {
    let energy = 0;
    for (let octave = 2; octave <= 6; octave++) {
      const freq = 261.63 * Math.pow(2, octave - 4 + pc / 12);
      if (freq >= effSampleRate / 2) continue;
      const omega = 2 * Math.PI * freq / effSampleRate;
      const coeff = 2 * Math.cos(omega);
      let s1 = 0, s2 = 0;
      for (let n = 0; n < downLen; n++) {
        const s0 = signal[n] + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      energy += s1 * s1 + s2 * s2 - coeff * s1 * s2;
    }
    chromagram[pc] = energy;
  }

  // Pearson correlation
  function pearson(a: number[], b: number[]): number {
    const n = a.length;
    let sumA = 0, sumB = 0;
    for (let i = 0; i < n; i++) { sumA += a[i]; sumB += b[i]; }
    const mA = sumA / n, mB = sumB / n;
    let num = 0, vA = 0, vB = 0;
    for (let i = 0; i < n; i++) {
      const da = a[i] - mA, db = b[i] - mB;
      num += da * db; vA += da * da; vB += db * db;
    }
    return num / (Math.sqrt(vA * vB) || 1);
  }

  let bestKey = 'C';
  let bestScore = -Infinity;
  for (let root = 0; root < 12; root++) {
    const rotated = Array.from({ length: 12 }, (_, i) => chromagram[(root + i) % 12]);
    const score = Math.max(pearson(rotated, MAJOR_PROFILE), pearson(rotated, MINOR_PROFILE));
    if (score > bestScore) { bestScore = score; bestKey = KEYS[root]; }
  }
  return bestKey;
}

// Converte um AudioBuffer em um arquivo Wav (Blob) que pode ser tocado pelo navegador.
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numOfChan = buffer.numberOfChannels;
  const dataBytes = buffer.length * numOfChan * 2;
  const length = dataBytes + 44;
  const bufferArray = new ArrayBuffer(length);
  const view = new DataView(bufferArray);
  const channels = [];
  let offset = 0;
  let pos = 0;
  let i;
  let sample;

  function setUint16(data: number) {
    view.setUint16(offset, data, true);
    offset += 2;
  }
  function setUint32(data: number) {
    view.setUint32(offset, data, true);
    offset += 4;
  }

  // Header RIFF
  setUint32(0x46464952); // "RIFF"
  setUint32(length - 8); // file length - 8
  setUint32(0x45564157); // "WAVE"
  setUint32(0x20746d66); // "fmt "
  setUint32(16);         // length
  setUint16(1);          // PCM
  setUint16(numOfChan);
  setUint32(buffer.sampleRate);
  setUint32(buffer.sampleRate * 2 * numOfChan); // avg bytes
  setUint16(numOfChan * 2); // block align
  setUint16(16);         // 16-bit
  setUint32(0x61746164); // "data"
  setUint32(dataBytes);  // chunk length (PCM bytes only)

  for (i = 0; i < buffer.numberOfChannels; i++) {
    channels.push(buffer.getChannelData(i));
  }

  while (pos < buffer.length) {
    for (i = 0; i < numOfChan; i++) {
      sample = Math.max(-1, Math.min(1, channels[i][pos]));
      sample = (0.5 + sample < 0 ? sample * 32768 : sample * 32767) | 0;
      view.setInt16(offset, sample, true);
      offset += 2;
    }
    pos++;
  }

  return new Blob([bufferArray], { type: "audio/wav" });
}

// Serializa Float32Array mono diretamente para WAV — sem depender de AudioContext.
function float32MonoToWavBlob(data: Float32Array, sampleRate: number): Blob {
  const dataBytes = data.length * 2; // 16-bit
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  view.setUint32(0,  0x46464952, true); // "RIFF"
  view.setUint32(4,  36 + dataBytes, true);
  view.setUint32(8,  0x45564157, true); // "WAVE"
  view.setUint32(12, 0x20746d66, true); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);          // PCM
  view.setUint16(22, 1, true);          // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x61746164, true); // "data"
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < data.length; i++) {
    const s = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(offset, s < 0 ? s * 32768 : s * 32767, true);
    offset += 2;
  }

  return new Blob([buf], { type: 'audio/wav' });
}

// ═══════════════════════════════════════════════════════════════════════
// NOVO ALGORITMO DE DETECÇÃO DE BPM — Spectral Flux + Autocorrelação
// ═══════════════════════════════════════════════════════════════════════

/**
 * Detecta BPM usando Spectral Flux Onset Detection + Autocorrelação.
 * Muito mais preciso que o music-tempo para faixas reais de bateria/baixo.
 */
export function detectBPM(audioBuffer: AudioBuffer): { bpm: number; beats: number[] } {
  const sampleRate = audioBuffer.sampleRate;

  // 1) Mix to mono
  const ch0 = audioBuffer.getChannelData(0);
  let mono: Float32Array;
  if (audioBuffer.numberOfChannels >= 2) {
    const ch1 = audioBuffer.getChannelData(1);
    mono = new Float32Array(ch0.length);
    for (let i = 0; i < ch0.length; i++) mono[i] = (ch0[i] + ch1[i]) * 0.5;
  } else {
    mono = new Float32Array(ch0);
  }

  // 2) Calcular onset envelope via energia em janelas curtas
  const hopSize = Math.round(sampleRate * 0.01); // 10ms hop
  const windowSize = Math.round(sampleRate * 0.023); // ~23ms window
  const numFrames = Math.floor((mono.length - windowSize) / hopSize);
  const onsetEnvelope = new Float32Array(numFrames);

  for (let frame = 0; frame < numFrames; frame++) {
    const start = frame * hopSize;
    let energy = 0;
    for (let j = 0; j < windowSize; j++) {
      const s = mono[start + j];
      energy += s * s;
    }
    onsetEnvelope[frame] = Math.sqrt(energy / windowSize);
  }

  // 3) Diferenciação (half-wave rectification) — detectar apenas subidas de energia
  const diff = new Float32Array(numFrames);
  for (let i = 1; i < numFrames; i++) {
    const d = onsetEnvelope[i] - onsetEnvelope[i - 1];
    diff[i] = d > 0 ? d : 0;
  }

  // 4) Low-pass filter na onset function para suavizar
  const smoothed = new Float32Array(numFrames);
  const smoothWindow = 5;
  for (let i = 0; i < numFrames; i++) {
    let sum = 0;
    let count = 0;
    for (let j = -smoothWindow; j <= smoothWindow; j++) {
      const idx = i + j;
      if (idx >= 0 && idx < numFrames) {
        sum += diff[idx];
        count++;
      }
    }
    smoothed[i] = sum / count;
  }

  // 5) Autocorrelação na onset envelope suavizada
  // Range de BPM: 60-200 BPM
  const framesPerSecond = sampleRate / hopSize;
  const minBPM = 60;
  const maxBPM = 200;
  const minLag = Math.floor(framesPerSecond * 60 / maxBPM);
  const maxLag = Math.ceil(framesPerSecond * 60 / minBPM);

  // Usar apenas uma janela de análise (os primeiros 30s ou toda a música)
  const analysisFrames = Math.min(numFrames, Math.floor(30 * framesPerSecond));
  const autocorr = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let count = 0;
    for (let i = 0; i < analysisFrames - lag; i++) {
      sum += smoothed[i] * smoothed[i + lag];
      count++;
    }
    autocorr[lag] = count > 0 ? sum / count : 0;
  }

  // 6) Encontrar picos na autocorrelação
  interface BpmCandidate {
    bpm: number;
    score: number;
    lag: number;
  }
  const candidates: BpmCandidate[] = [];

  for (let lag = minLag + 1; lag < maxLag; lag++) {
    // Pico local
    if (autocorr[lag] > autocorr[lag - 1] && autocorr[lag] > autocorr[lag + 1]) {
      const bpmVal = (framesPerSecond * 60) / lag;
      candidates.push({ bpm: Math.round(bpmVal), score: autocorr[lag], lag });
    }
  }

  // Ordenar por score
  candidates.sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    // Fallback: pegar o lag com maior autocorrelação
    let bestLag = minLag;
    let bestVal = -Infinity;
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (autocorr[lag] > bestVal) {
        bestVal = autocorr[lag];
        bestLag = lag;
      }
    }
    const bpm = Math.round((framesPerSecond * 60) / bestLag);
    return { bpm, beats: generateBeatsFromBPM(bpm, audioBuffer.duration) };
  }

  // 7) Selecionar melhor candidato, preferindo BPMs comuns de música
  // Músicas geralmente ficam entre 80-160 BPM
  let bestBpm = candidates[0].bpm;
  const topScore = candidates[0].score;

  // Verificar se algum candidato no range 80-160 tem score similar (>70% do top)
  for (const c of candidates) {
    if (c.bpm >= 80 && c.bpm <= 170 && c.score > topScore * 0.7) {
      bestBpm = c.bpm;
      break;
    }
  }

  // 8) Verificar harmônicas: se 2x do BPM encontrado tem score alto, pode ser que
  // estamos detectando metade do tempo real
  const doubleBpmLag = Math.round(framesPerSecond * 60 / (bestBpm * 2));
  if (doubleBpmLag >= minLag && doubleBpmLag <= maxLag) {
    const doubleScore = autocorr[doubleBpmLag];
    if (doubleScore > topScore * 0.85 && bestBpm * 2 <= 200) {
      // O dobro é quase tão forte, verificar se faz mais sentido musical
      if (bestBpm < 80) {
        bestBpm = bestBpm * 2;
      }
    }
  }

  // 9) Verificar sub-harmônica: se metade do BPM tem score alto, pode ser que
  // estamos detectando o dobro
  const halfBpmLag = Math.round(framesPerSecond * 60 / (bestBpm / 2));
  if (halfBpmLag >= minLag && halfBpmLag <= maxLag) {
    const halfScore = autocorr[halfBpmLag];
    if (halfScore > topScore * 0.85 && bestBpm > 160) {
      bestBpm = Math.round(bestBpm / 2);
    }
  }

  // 10) Refinar com resolução mais fina em torno do candidato
  const refinedBpm = refineBPM(smoothed, analysisFrames, framesPerSecond, bestBpm);

  // 11) Gerar posições de beats
  const beats = generateBeatsFromBPM(refinedBpm, audioBuffer.duration);

  return { bpm: refinedBpm, beats };
}

/**
 * Refina o BPM com resolução de 0.5 BPM em torno do valor candidato
 */
function refineBPM(
  envelope: Float32Array,
  analysisFrames: number,
  framesPerSecond: number,
  roughBpm: number
): number {
  let bestBpm = roughBpm;
  let bestScore = -Infinity;

  // Testar BPMs com resolução de 0.5 num range de ±5 BPM
  for (let bpmTest = roughBpm - 5; bpmTest <= roughBpm + 5; bpmTest += 0.5) {
    if (bpmTest < 40 || bpmTest > 250) continue;
    const lag = framesPerSecond * 60 / bpmTest;
    const lagFloor = Math.floor(lag);
    const lagCeil = lagFloor + 1;
    const frac = lag - lagFloor;

    // Interpolação linear da autocorrelação
    let sum = 0;
    let count = 0;
    for (let i = 0; i < analysisFrames - lagCeil; i++) {
      const valFloor = envelope[i] * envelope[i + lagFloor];
      const valCeil = envelope[i] * envelope[i + lagCeil];
      sum += valFloor * (1 - frac) + valCeil * frac;
      count++;
    }
    const score = count > 0 ? sum / count : 0;

    if (score > bestScore) {
      bestScore = score;
      bestBpm = bpmTest;
    }
  }

  return Math.round(bestBpm);
}

/**
 * Gera posições de beats uniformemente espaçadas a partir do BPM
 */
function generateBeatsFromBPM(bpm: number, duration: number): number[] {
  const secondsPerBeat = 60 / bpm;
  const beats: number[] = [];
  let t = 0;
  while (t < duration) {
    beats.push(t);
    t += secondsPerBeat;
  }
  return beats;
}

// Gera posições de click a partir de beats detectados + extrapolação
function buildClickPositions(beats: number[], bpm: number, duration: number): number[] {
  const secondsPerBeat = 60 / bpm;
  const positions: number[] = [];

  if (beats.length > 0) {
    // Extrapolate backward from first beat to t=0
    let t = beats[0];
    while (t - secondsPerBeat >= -0.01) {
      t -= secondsPerBeat;
      if (t >= 0) positions.push(t);
    }
    // Add all detected beats
    for (const b of beats) {
      if (b < duration) positions.push(b);
    }
    // Extrapolate forward from last beat
    const lastBeat = beats[beats.length - 1];
    t = lastBeat + secondsPerBeat;
    while (t < duration) {
      positions.push(t);
      t += secondsPerBeat;
    }
  } else {
    // No beats detected: pure mathematical grid from 0
    let t = 0;
    while (t < duration) {
      positions.push(t);
      t += secondsPerBeat;
    }
  }

  return positions.sort((a, b) => a - b);
}

function renderClickPositions(positions: number[], duration: number, sampleRate: number): Promise<AudioBuffer> {
  const length = Math.ceil(duration * sampleRate);
  const offlineCtx = new OfflineAudioContext(1, length, sampleRate);
  for (const pos of positions) {
    const osc = offlineCtx.createOscillator();
    const gain = offlineCtx.createGain();
    osc.frequency.setValueAtTime(1000, pos);
    gain.gain.setValueAtTime(0.9, pos);
    gain.gain.exponentialRampToValueAtTime(0.001, pos + 0.05);
    osc.connect(gain);
    gain.connect(offlineCtx.destination);
    osc.start(pos);
    osc.stop(pos + 0.06);
  }
  return offlineCtx.startRendering();
}

// Analisa um AudioBuffer já decodificado (sem precisar de arquivo/URL)
export async function analyzeBufferAndGenerateClick(
  audioBuffer: AudioBuffer,
  onProgress: (msg: string) => void
): Promise<{ bpm: number, clickTrackUrl: string }> {
  try {
    onProgress("Preparando áudio para análise...");

    onProgress("Analisando os tempos da música (onset detection + autocorrelação)...");

    const { bpm, beats } = detectBPM(audioBuffer);

    onProgress(`BPM detectado: ${bpm}. Gerando click sincronizado...`);

    const positions = buildClickPositions(beats, bpm, audioBuffer.duration);
    const rendered = await renderClickPositions(positions, audioBuffer.duration, audioBuffer.sampleRate);
    const clickBlob = audioBufferToWavBlob(rendered);
    const clickTrackUrl = URL.createObjectURL(clickBlob);

    return { bpm, clickTrackUrl };
  } catch (error) {
    console.error("Erro na análise de BPM", error);
    return { bpm: 120, clickTrackUrl: '' };
  }
}

// Mantido para compatibilidade (caso ainda seja chamado com URL)
export async function analyzeAudioAndGenerateClick(
  audioUrl: string,
  onProgress: (msg: string) => void
): Promise<{ bpm: number, clickTrackUrl: string }> {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioContext();
    onProgress("Decodificando áudio...");
    const response = await fetch(audioUrl);
    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    return analyzeBufferAndGenerateClick(audioBuffer, onProgress);
  } catch (error) {
    console.error("Erro ao decodificar áudio para análise", error);
    return { bpm: 120, clickTrackUrl: '' };
  }
}

export type ClickSoundType = 'logic' | 'blip' | 'classic' | 'cowbell';
export type TimeSignatureType = '3/4' | '4/4' | '5/4' | '6/8' | '7/8' | '12/8';

function getBeatsPerMeasure(ts: TimeSignatureType): number {
  switch (ts) {
    case '3/4': return 3;
    case '4/4': return 4;
    case '5/4': return 5;
    case '6/8': return 6;
    case '7/8': return 7;
    case '12/8': return 12;
    default: return 4;
  }
}

/**
 * Synthesize a single click sample directly into a Float32Array.
 * Returns the number of samples written.
 */
function synthesizeClick(
  data: Float32Array,
  startSample: number,
  sampleRate: number,
  sound: ClickSoundType,
  isAccented: boolean
): void {
  const vol = isAccented ? 1.0 : 0.65;

  if (sound === 'logic') {
    // Sine wave, sharp attack. Accented = 1500Hz, normal = 1000Hz
    const freq = isAccented ? 1500 : 1000;
    const clickLen = Math.round(sampleRate * 0.045);
    const end = Math.min(startSample + clickLen, data.length);
    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      data[i] += Math.sin(2 * Math.PI * freq * t) * Math.exp(-90 * t) * vol;
    }
  } else if (sound === 'blip') {
    // Triangle wave with pitch drop
    const freqStart = isAccented ? 2400 : 1800;
    const freqEnd = isAccented ? 900 : 700;
    const clickLen = Math.round(sampleRate * 0.04);
    const end = Math.min(startSample + clickLen, data.length);
    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const dur = clickLen / sampleRate;
      const freq = freqStart + (freqEnd - freqStart) * (t / dur);
      // Triangle wave approximation via asin(sin(...))
      const phase = 2 * Math.PI * freq * t;
      const triangle = (2 / Math.PI) * Math.asin(Math.sin(phase));
      data[i] += triangle * Math.exp(-100 * t) * vol * 0.85;
    }
  } else if (sound === 'classic') {
    // Square-ish wave (clipped sine), very short and punchy
    const freq = isAccented ? 1200 : 800;
    const clickLen = Math.round(sampleRate * 0.025);
    const end = Math.min(startSample + clickLen, data.length);
    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const raw = Math.sin(2 * Math.PI * freq * t);
      const clipped = Math.max(-0.8, Math.min(0.8, raw * 2));
      data[i] += clipped * Math.exp(-120 * t) * vol * 0.7;
    }
  } else if (sound === 'cowbell') {
    // Two detuned oscillators for metallic timbre
    const f1 = isAccented ? 587 : 545;
    const f2 = isAccented ? 870 : 815;
    const clickLen = Math.round(sampleRate * 0.10);
    const end = Math.min(startSample + clickLen, data.length);
    for (let i = startSample; i < end; i++) {
      const t = (i - startSample) / sampleRate;
      const s1 = Math.sin(2 * Math.PI * f1 * t);
      const s2 = Math.sin(2 * Math.PI * f2 * t);
      // Clipped mix for metallic character
      const mix = Math.max(-1, Math.min(1, (s1 + s2 * 0.7) * 1.5));
      data[i] += mix * Math.exp(-35 * t) * vol * 0.55;
    }
  }
}

export async function generateManualClickTrack(
  bpm: number,
  durationInSeconds: number,
  onProgress: (msg: string) => void,
  clickSound: ClickSoundType = 'logic',
  accentBeat1: boolean = true,
  timeSignature: TimeSignatureType = '4/4'
): Promise<{ bpm: number; clickTrackUrl: string }> {
  try {
    const sampleRate = 44100;
    const safeDuration = Math.max(1, durationInSeconds);
    const totalSamples = Math.ceil(sampleRate * safeDuration);

    onProgress(`Sintetizando faixa de Metrônomo Manual (${bpm} BPM, ${timeSignature})...`);

    const secondsPerBeat = 60 / bpm;
    const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
    const data = new Float32Array(totalSamples);

    // Síntese direta: sem OfflineAudioContext — zero risco de limite de nós
    let beat = 0;
    while (true) {
      const beatStart = Math.round(beat * sampleRate * secondsPerBeat);
      if (beatStart >= totalSamples) break;

      const isDownbeat = accentBeat1 && (beat % beatsPerMeasure === 0);
      synthesizeClick(data, beatStart, sampleRate, clickSound, isDownbeat);
      beat++;
    }

    onProgress('Convertendo áudio sintetizado...');
    const clickBlob = float32MonoToWavBlob(data, sampleRate);
    const clickTrackUrl = URL.createObjectURL(clickBlob);

    return { bpm, clickTrackUrl };
  } catch (error) {
    console.error('Erro ao gerar metrônomo manual', error);
    return { bpm, clickTrackUrl: '' };
  }
}

// ═══════════════════════════════════════════════════════════════════════
// CLICK TRACK FROM SAMPLE LIBRARY
// ═══════════════════════════════════════════════════════════════════════
import type { ClickTrackType, ClickSubdivision } from './clickLibrary';
import { getClickSampleUrl, CLICK_SUBDIVISIONS } from './clickLibrary';
import { attackSeconds } from './clickAttack';

/**
 * Trabalho seguido do gerador do click antes de ceder a vez (Ruling T27-gerador): montar o WAV
 * de uma música inteira de uma vez travava a thread principal (medido no Chrome 157: 490 a 550 ms
 * em 5 min, 884 ms em 10 min) e um play nesse instante esperava. Em pedaços de 4 ms, um play no
 * meio sai em 2 a 11 ms (com 8 ms, 10 a 18 ms) e a montagem leva ~1,1 s em 5 min (antes ~0,5 s).
 */
const CLICK_RENDER_SLICE_MS = 4;

/** Cede a vez (a tela e um play pedido passam) quando o pedaço de trabalho já passou do tempo. */
function makeSliceYield(): () => Promise<void> | null {
  let sliceStart = performance.now();
  return () => {
    if (performance.now() - sliceStart < CLICK_RENDER_SLICE_MS) return null;
    return new Promise<void>((resolve) => setTimeout(() => { sliceStart = performance.now(); resolve(); }, 0));
  };
}

/**
 * O mesmo WAV do float32MonoToWavBlob (cabeçalho e amostras byte a byte iguais, testado em
 * manualClickTrack.test.ts), escrito em pedaços que cedem a vez.
 */
async function float32MonoToWavBlobInSlices(data: Float32Array, sampleRate: number, yieldIfDue: () => Promise<void> | null): Promise<Blob> {
  const dataBytes = data.length * 2; // 16-bit
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);

  view.setUint32(0,  0x46464952, true); // "RIFF"
  view.setUint32(4,  36 + dataBytes, true);
  view.setUint32(8,  0x45564157, true); // "WAVE"
  view.setUint32(12, 0x20746d66, true); // "fmt "
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);          // PCM
  view.setUint16(22, 1, true);          // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x61746164, true); // "data"
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < data.length; i++) {
    const s = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(offset, s < 0 ? s * 32768 : s * 32767, true);
    offset += 2;
    // Confere o tempo a cada 64 mil amostras (~1 ms de trabalho).
    if ((i & 0xffff) === 0xffff) {
      const pause = yieldIfDue();
      if (pause) await pause;
    }
  }

  return new Blob([buf], { type: 'audio/wav' });
}

/**
 * Prazo pra amostra do click chegar (revisão macro BC, BC2-I3). Na web, um pacote perdido sem queda
 * da conexão deixava o pedido esperando por minutos, e a janela do Metrônomo (que não fecha
 * enquanto gera) ficava presa por cima do palco. Passado o prazo, o pedido é cancelado e a geração
 * falha com a frase abaixo, pelo caminho de erro de sempre.
 */
export const CLICK_SAMPLE_TIMEOUT_MS = 15_000;
export const CLICK_SAMPLE_TIMEOUT_MESSAGE = 'A amostra do click não chegou em 15 segundos. Confira a conexão e tente de novo.';

/** Baixa a amostra do click com prazo (o pedido e o corpo da resposta). */
async function fetchClickSample(url: string): Promise<ArrayBuffer> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A corrida segura também o que não respeita o cancelamento.
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(new Error(CLICK_SAMPLE_TIMEOUT_MESSAGE));
    }, CLICK_SAMPLE_TIMEOUT_MS);
  });
  try {
    const res = await Promise.race([fetch(url, { signal: ctrl.signal }), deadline]);
    if (!res.ok) throw new Error(`Click sample not found: ${url}`);
    return await Promise.race([res.arrayBuffer(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Onde a grade do click cai na música (vem de detectBeatGrid em lib/beatGrid). */
export interface ClickGridAlignment {
  /** Segundos do primeiro tempo (pode ser negativo/maior que um tempo: é normalizado). */
  firstBeat: number;
  /** Qual tempo, a partir de firstBeat, é o "1" do compasso. */
  downbeat: number;
}

export async function generateManualClickTrackFromSample(
  type: ClickTrackType,
  subdivision: ClickSubdivision,
  bpm: number,
  durationInSeconds: number,
  accentBeat1: boolean,
  timeSignature: TimeSignatureType,
  // Sem grade, o 1º click fica em 0:00 (comportamento antigo, usado no click "solto").
  grid?: ClickGridAlignment
): Promise<{ clickTrackUrl: string }> {
  const sampleRate = 44100;
  const sampleUrl = getClickSampleUrl(type, subdivision);

  // Decode sample at target rate
  const tmpCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate });
  let sampleBytes: ArrayBuffer;
  try {
    sampleBytes = await fetchClickSample(sampleUrl);
  } catch (e) {
    await tmpCtx.close().catch(() => {});
    throw e;
  }
  const sampleBuffer = await tmpCtx.decodeAudioData(sampleBytes);
  await tmpCtx.close().catch(() => {});
  // A montagem (ticks e WAV) cede a vez a cada ~8 ms: nenhuma tarefa longa na thread principal.
  const yieldIfDue = makeSliceYield();

  // Mix to mono
  const sampleLen = sampleBuffer.length;
  const sampleData = new Float32Array(sampleLen);
  for (let c = 0; c < sampleBuffer.numberOfChannels; c++) {
    const ch = sampleBuffer.getChannelData(c);
    for (let i = 0; i < sampleLen; i++) sampleData[i] += ch[i] / sampleBuffer.numberOfChannels;
  }

  const subBeats = CLICK_SUBDIVISIONS.find(s => s.id === subdivision)?.subBeats ?? 1;
  const secondsPerBeat = 60 / bpm;
  const secondsPerTick = secondsPerBeat / subBeats;
  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  const totalSamples = Math.ceil(sampleRate * Math.max(1, durationInSeconds));
  const output = new Float32Array(totalSamples);

  // Cada click é posicionado pelo tempo ABSOLUTO (âncora + n × período), nunca
  // somando intervalos: zero erro acumulado ao longo da música. Ticks antes da
  // âncora (n negativo) também entram, desde que caiam em t >= 0.
  // A amostra leva um tempo pra soar (o ataque, até 5,3 ms no Percussive; ver
  // clickAttack.ts): cada click entra adiantado por esse tempo, pra que o início
  // audível caia em t. Perto de 0:00 o adiantamento fica preso em 0.
  const attack = attackSeconds(type, subdivision);
  const anchor = grid?.firstBeat ?? 0;
  const downbeat = grid?.downbeat ?? 0;
  const mod = (a: number, m: number) => ((a % m) + m) % m;
  let tick = Math.ceil(-anchor / secondsPerTick - 1e-9);
  while (true) {
    const t = anchor + tick * secondsPerTick;
    const tickStart = Math.round(t * sampleRate);
    if (tickStart >= totalSamples) break;
    if (tickStart < 0) { tick++; continue; }

    const beatIndex = Math.floor(tick / subBeats);
    const subIndex = mod(tick, subBeats);
    const isDownbeat = accentBeat1 && mod(beatIndex - downbeat, beatsPerMeasure) === 0 && subIndex === 0;
    const vol = isDownbeat ? 1.0 : subIndex === 0 ? 0.65 : 0.45;

    const at = Math.max(0, Math.round((t - attack) * sampleRate));
    const copyLen = Math.min(sampleLen, totalSamples - at);
    for (let i = 0; i < copyLen; i++) {
      output[at + i] = Math.max(-1, Math.min(1, output[at + i] + sampleData[i] * vol));
    }
    tick++;
    const pause = yieldIfDue();
    if (pause) await pause;
  }

  return { clickTrackUrl: URL.createObjectURL(await float32MonoToWavBlobInSlices(output, sampleRate, yieldIfDue)) };
}

export async function generateEndlessClickTrackFromSample(
  type: ClickTrackType,
  subdivision: ClickSubdivision,
  bpm: number
): Promise<{ clickBlob: Blob }> {
  const secondsPerBeat = 60 / bpm;
  const measureDuration = secondsPerBeat * 4;
  // No loop não há música pra alinhar, só a regularidade conta. Com a grade em 0:00
  // o 1º click ficaria preso em 0 e os outros sairiam adiantados pelo ataque, e o
  // loop teria um intervalo curto e outro longo. Com a grade atrasada pelo ataque, a
  // compensação desfaz o atraso: os clicks caem em 0, P, 2P e 3P e o loop fica regular.
  const { clickTrackUrl } = await generateManualClickTrackFromSample(
    type, subdivision, bpm, measureDuration, true, '4/4', { firstBeat: attackSeconds(type, subdivision), downbeat: 0 }
  );
  const res = await fetch(clickTrackUrl);
  const blob = await res.blob();
  URL.revokeObjectURL(clickTrackUrl);
  return { clickBlob: blob };
}

export async function generateEndlessClickTrack(
  bpm: number
): Promise<{ bpm: number; clickBlob: Blob }> {
  try {
    const sampleRate = 44100;
    // Generate exactly 1 measure of 4/4 sync
    const secondsPerBeat = 60 / bpm;
    const durationInSeconds = secondsPerBeat * 4;
    const length = sampleRate * durationInSeconds;
    
    // Create OfflineAudioContext to render just 1 measure
    const offlineCtx = new OfflineAudioContext(1, length, sampleRate);

    let beatTime = 0;
    // 4 beats
    for (let i = 0; i < 4; i++) {
        const osc = offlineCtx.createOscillator();
        const gain = offlineCtx.createGain();
        
        // Primeiro beat (forte) em 1500Hz, outros (fraco) em 1000Hz
        const freq = i === 0 ? 1500 : 1000;
        
        osc.frequency.setValueAtTime(freq, beatTime);
        osc.frequency.exponentialRampToValueAtTime(0.001, beatTime + 0.05);

        // Volume mais alto no primeiro beat
        const vol = i === 0 ? 1 : 0.7;
        gain.gain.setValueAtTime(vol, beatTime);
        gain.gain.exponentialRampToValueAtTime(0.001, beatTime + 0.05);

        osc.connect(gain);
        gain.connect(offlineCtx.destination);

        osc.start(beatTime);
        osc.stop(beatTime + 0.05);

        beatTime += secondsPerBeat;
    }

    const renderedBuffer = await offlineCtx.startRendering();
    const clickBlob = audioBufferToWavBlob(renderedBuffer);

    return { bpm, clickBlob };
  } catch (error) {
    console.error("Erro ao gerar metrônomo infinito loop", error);
    throw error;
  }
}
