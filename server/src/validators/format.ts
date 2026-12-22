import { fileTypeFromBuffer } from 'file-type';
import { ImageRejection } from '../domain/rejections.js';

export type ImageFormat = 'jpeg' | 'png' | 'heic';

const MIME_TO_FORMAT: Record<string, ImageFormat> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heic',
  'image/heic-sequence': 'heic',
  'image/heif-sequence': 'heic',
};

/** Detects the real format from magic bytes; the declared extension/MIME type is never trusted. */
export async function detectFormat(buffer: Buffer): Promise<ImageFormat> {
  const type = await fileTypeFromBuffer(buffer);
  const format = type ? MIME_TO_FORMAT[type.mime] : undefined;
  if (!format) {
    throw new ImageRejection('UNSUPPORTED_FORMAT', { detected: type?.mime ?? 'unknown' });
  }
  return format;
}
