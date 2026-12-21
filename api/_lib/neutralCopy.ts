// Copia o áudio enviado pra um nome neutro antes de mandar pra um serviço de fora.
// O endereço original leva o código do usuário e o nome do arquivo (temp/{userId}/...);
// o neutro não diz de quem é nem que música é. No MP3, no AAC e no WAV a cópia também sai sem as
// etiquetas de dentro do arquivo (título, artista, álbum, capa), que diriam que música é.

import { randomUUID } from 'node:crypto'
import { CopyObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { canStripTags, stripAudioTags } from './stripAudioTags.js'

const FOLDER = 'temp/sep'

/** Devolve o endereço público da cópia. Lança se o R2 falhar. */
export async function copyToNeutralName(audioUrl: string, publicPrefix: string): Promise<string> {
  const accountId = process.env.VITE_R2_ACCOUNT_ID || process.env.R2_ACCOUNT_ID
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  if (!accountId || !accessKeyId || !secretAccessKey) throw new Error('R2 sem configuração pra copiar o áudio')
  const bucket = process.env.VITE_R2_BUCKET_NAME || 'multitracks-bucket'

  const key = decodeURIComponent(new URL(audioUrl).pathname).replace(/^\/+/, '')
  // Só a extensão passa adiante: a MVSEP usa pra reconhecer o formato.
  const ext = /\.([a-z0-9]{2,5})$/i.exec(key)?.[1].toLowerCase() ?? 'mp3'
  const neutralKey = `${FOLDER}/${randomUUID().replaceAll('-', '')}.${ext}`

  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
  })
  const source = `${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`
  if (!canStripTags(ext)) {
    await s3.send(new CopyObjectCommand({ Bucket: bucket, CopySource: source, Key: neutralKey }))
    return `${publicPrefix}${neutralKey}`
  }
  const original = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  if (!original.Body) throw new Error('R2 devolveu o áudio vazio')
  const bytes = stripAudioTags(await original.Body.transformToByteArray(), ext)
  // Etiqueta corrompida que diz ser maior que o arquivo: não sobra som. Lança, e o Replicate assume.
  if (bytes.length === 0) throw new Error('o áudio ficou vazio sem as etiquetas')
  await s3.send(new PutObjectCommand({
    Bucket: bucket,
    Key: neutralKey,
    Body: bytes,
    ContentType: original.ContentType || (ext === 'wav' ? 'audio/wav' : ext === 'aac' ? 'audio/aac' : 'audio/mpeg'),
  }))
  return `${publicPrefix}${neutralKey}`
}
