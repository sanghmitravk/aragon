import { validationConfig } from '../config/validation.js';
import { ImageRejection } from '../domain/rejections.js';
import type { DetectedFace } from '../lib/faceModel.js';
import type { Region } from './blur.js';

export interface FaceAnalysis {
  face: DetectedFace;
  areaRatio: number;
}

/** Enforces exactly one face covering a large enough part of the image. */
export function assertSingleLargeFace(
  faces: DetectedFace[],
  imageWidth: number,
  imageHeight: number,
  minAreaRatio = validationConfig.faceMinAreaRatio,
): FaceAnalysis {
  if (faces.length === 0) {
    throw new ImageRejection('NO_FACE', { faceCount: 0 });
  }
  if (faces.length > 1) {
    throw new ImageRejection('MULTIPLE_FACES', { faceCount: faces.length });
  }
  const face = faces[0]!;
  const areaRatio = (face.box.width * face.box.height) / (imageWidth * imageHeight);
  if (areaRatio < minAreaRatio) {
    throw new ImageRejection('FACE_TOO_SMALL', {
      faceAreaRatio: Math.round(areaRatio * 1000) / 1000,
      minAreaRatio,
    });
  }
  return { face, areaRatio };
}

/** Face box clamped to the analysis image, then multiplied by `scale` into another image's coordinates. */
export function faceRegion(
  face: DetectedFace,
  analysisWidth: number,
  analysisHeight: number,
  scale = 1,
): Region {
  const left = Math.max(0, Math.floor(face.box.x));
  const top = Math.max(0, Math.floor(face.box.y));
  const right = Math.min(analysisWidth, Math.ceil(face.box.x + face.box.width));
  const bottom = Math.min(analysisHeight, Math.ceil(face.box.y + face.box.height));
  return {
    left: Math.floor(left * scale),
    top: Math.floor(top * scale),
    width: Math.max(1, Math.floor((right - left) * scale)),
    height: Math.max(1, Math.floor((bottom - top) * scale)),
  };
}
