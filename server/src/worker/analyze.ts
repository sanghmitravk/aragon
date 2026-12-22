import sharp from 'sharp';
import { validationConfig } from '../config/validation.js';
import { ImageRejection } from '../domain/rejections.js';
import { detectFaces } from '../lib/faceModel.js';
import { assertNotBlurry, blurScore } from '../validators/blur.js';
import { assertSingleLargeFace, faceRegion } from '../validators/faces.js';
import { detectFormat, type ImageFormat } from '../validators/format.js';
import { dHash } from '../validators/similarity.js';
import { assertFileSize, assertResolution } from '../validators/size.js';
import { decodeImage, type DecodedImage } from './decode.js';

export interface AnalysisResult {
  format?: ImageFormat;
  decoded?: DecodedImage;
  phash?: bigint;
  metrics: Record<string, unknown>;
  rejection: ImageRejection | null;
}

/**
 * Runs every per-image rule (cheapest first, stopping at the first failure).
 * Cross-image similarity needs the database and is checked by the job afterwards.
 */
export async function analyzeImage(buffer: Buffer): Promise<AnalysisResult> {
  const metrics: Record<string, unknown> = { bytes: buffer.length };
  const result: AnalysisResult = { metrics, rejection: null };

  try {
    result.format = await detectFormat(buffer);
    metrics.format = result.format;
    assertFileSize(buffer.length);

    try {
      result.decoded = await decodeImage(buffer, result.format);
    } catch (err) {
      throw new ImageRejection('UNSUPPORTED_FORMAT', {
        decodeError: err instanceof Error ? err.message : String(err),
      });
    }
    const { decoded } = result;
    result.phash = await dHash(decoded.processed);

    assertResolution(decoded.width, decoded.height);

    let analysis = decoded.analysis;
    let faces = await detectFaces(
      analysis.data,
      analysis.width,
      analysis.height,
      validationConfig.faceMinScore,
    );
    // Distant faces can vanish at the analysis size; retry once at full processed resolution
    // so they're reported as "too far away" rather than "no face".
    if (faces.length === 0 && decoded.processedWidth > analysis.width) {
      const full = await sharp(decoded.processed).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      analysis = { data: full.data, width: full.info.width, height: full.info.height };
      faces = await detectFaces(analysis.data, analysis.width, analysis.height, validationConfig.faceMinScore);
      metrics.fullResolutionPass = true;
    }
    metrics.faceCount = faces.length;
    metrics.faceScores = faces.map((f) => Math.round(f.score * 100) / 100);

    // Heavy blur also defeats the face detector; report the root cause, not "no face".
    if (faces.length === 0) {
      const imageBlur = await blurScore(decoded.processed);
      metrics.blurScore = Math.round(imageBlur * 10) / 10;
      assertNotBlurry(imageBlur);
    }

    const { face, areaRatio } = assertSingleLargeFace(faces, analysis.width, analysis.height);
    metrics.faceAreaRatio = Math.round(areaRatio * 1000) / 1000;

    const scale = decoded.processedWidth / analysis.width;
    const score = await blurScore(
      decoded.processed,
      faceRegion(face, analysis.width, analysis.height, scale),
    );
    metrics.blurScore = Math.round(score * 10) / 10;
    assertNotBlurry(score);
  } catch (err) {
    if (!(err instanceof ImageRejection)) throw err;
    Object.assign(metrics, err.details);
    result.rejection = err;
  }

  return result;
}
