import sharp from 'sharp';
import { validationConfig } from '../config/validation.js';
import { ImageRejection } from '../domain/rejections.js';

/**
 * Variance of the Laplacian over a greyscale image. Computed in JS rather than with
 * sharp.convolve because sharp clamps negative responses to 0, which skews the variance.
 */
export function laplacianVariance(grey: Uint8Array | Buffer, width: number, height: number): number {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const lap = grey[i - width]! + grey[i + width]! + grey[i - 1]! + grey[i + 1]! - 4 * grey[i]!;
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Large regions are downscaled to this edge so the threshold is roughly scale-independent.
 * Small regions are never enlarged: upsampling smooths edges and would read as blur.
 */
const BLUR_SAMPLE_EDGE = 256;

/** Blur score of `region` (the face) or of the whole image when no region is given. */
export async function blurScore(image: Buffer, region?: Region): Promise<number> {
  let pipeline = sharp(image);
  if (region) pipeline = pipeline.extract(region);
  const { data, info } = await pipeline
    .greyscale()
    .resize(BLUR_SAMPLE_EDGE, BLUR_SAMPLE_EDGE, { fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return laplacianVariance(data, info.width, info.height);
}

export function assertNotBlurry(score: number, threshold = validationConfig.blurThreshold): void {
  if (score < threshold) {
    throw new ImageRejection('BLURRY', { blurScore: Math.round(score * 10) / 10, threshold });
  }
}
