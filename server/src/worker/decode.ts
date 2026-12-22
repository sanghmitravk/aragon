import heicConvert from 'heic-convert';
import sharp from 'sharp';
import { validationConfig } from '../config/validation.js';
import type { ImageFormat } from '../validators/format.js';

export interface DecodedImage {
  /** Upright dimensions of the original image. */
  width: number;
  height: number;
  /** Re-encoded, metadata-free JPEG (long edge <= processedMaxEdgePx). */
  processed: Buffer;
  processedWidth: number;
  /** WebP preview for the grid. */
  thumbnail: Buffer;
  /** Raw RGB pixels (long edge <= analysisMaxEdgePx) for face detection. */
  analysis: { data: Buffer; width: number; height: number };
}

export async function decodeImage(buffer: Buffer, format: ImageFormat): Promise<DecodedImage> {
  const cfg = validationConfig;

  // sharp's prebuilt libvips has no HEVC decoder, so HEIC goes through libheif (wasm) first.
  const input =
    format === 'heic'
      ? Buffer.from(await heicConvert({ buffer, format: 'JPEG', quality: 0.95 }))
      : buffer;

  const sharpOpts = { limitInputPixels: cfg.maxInputPixels, failOn: 'error' as const };
  const meta = await sharp(input, sharpOpts).metadata();
  if (!meta.width || !meta.height) throw new Error('Unable to read image dimensions');
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = rotated ? meta.height : meta.width;
  const height = rotated ? meta.width : meta.height;

  // .rotate() bakes in EXIF orientation; sharp drops all metadata (EXIF/GPS/ICC) on output by default.
  const { data: processed, info } = await sharp(input, sharpOpts)
    .rotate()
    .resize({
      width: cfg.processedMaxEdgePx,
      height: cfg.processedMaxEdgePx,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  const [thumbnail, analysis] = await Promise.all([
    sharp(processed)
      .resize(cfg.thumbnailEdgePx, cfg.thumbnailEdgePx, { fit: 'outside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer(),
    sharp(processed)
      .resize({
        width: cfg.analysisMaxEdgePx,
        height: cfg.analysisMaxEdgePx,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true }),
  ]);

  return {
    width,
    height,
    processed,
    processedWidth: info.width,
    thumbnail,
    analysis: { data: analysis.data, width: analysis.info.width, height: analysis.info.height },
  };
}
