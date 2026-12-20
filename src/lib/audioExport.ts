import { Mp3Encoder } from '@breezystack/lamejs';
import { audioBufferToWavBlob } from './AudioAnalyzer';

function floatTo16BitPCM(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return output;
}

export async function audioBlobToMp3Blob(srcBlob: Blob, kbps = 320): Promise<Blob> {
  const arrayBuffer = await srcBlob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  let audioBuffer: AudioBuffer;
  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    ctx.close();
  }

  const channels = Math.min(audioBuffer.numberOfChannels, 2);
  const sampleRate = audioBuffer.sampleRate;
  const left = floatTo16BitPCM(audioBuffer.getChannelData(0));
  const right = channels > 1 ? floatTo16BitPCM(audioBuffer.getChannelData(1)) : null;

  const encoder = new Mp3Encoder(channels, sampleRate, kbps);
  const blockSize = 1152;
  const chunks: Uint8Array[] = [];

  for (let i = 0; i < left.length; i += blockSize) {
    const l = left.subarray(i, i + blockSize);
    const r = right ? right.subarray(i, i + blockSize) : undefined;
    const buf = r ? encoder.encodeBuffer(l, r) : encoder.encodeBuffer(l);
    if (buf.length > 0) chunks.push(buf);
  }
  const tail = encoder.flush();
  if (tail.length > 0) chunks.push(tail);

  return new Blob(chunks as BlobPart[], { type: 'audio/mpeg' });
}

const CD_SAMPLE_RATE = 44100;

/**
 * Qualquer áudio que o aparelho decodifica vira um WAV de 16 bits a 44,1 kHz.
 * A taxa é fixa (OfflineAudioContext) pra não sair na da placa de som, que muda de máquina pra máquina.
 */
export async function audioBlobToWavBlob(srcBlob: Blob): Promise<Blob> {
  const ctx = new OfflineAudioContext(2, 1, CD_SAMPLE_RATE);
  return audioBufferToWavBlob(await ctx.decodeAudioData(await srcBlob.arrayBuffer()));
}
