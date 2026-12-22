const num = (key: string, fallback: number): number => {
  const raw = process.env[key];
  const value = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(value) ? value : fallback;
};

export const validationConfig = {
  minFileBytes: num('MIN_FILE_BYTES', 10 * 1024),
  minShortSidePx: num('MIN_SHORT_SIDE_PX', 512),
  // Variance of the Laplacian on the face crop; lower means blurrier. Calibrated on sample
  // portraits: in-focus faces score 20-215, a Gaussian blur of sigma >= 1.6 drops them to <= 15.5.
  blurThreshold: num('BLUR_THRESHOLD', 15),
  faceMinScore: num('FACE_MIN_SCORE', 0.5),
  // Face bounding box area divided by image area.
  faceMinAreaRatio: num('FACE_MIN_AREA_RATIO', 0.05),
  // Max Hamming distance between 64-bit dHashes to count as "too similar".
  similarityMaxHamming: num('SIMILARITY_MAX_HAMMING', 10),
  // Images are downscaled to this long edge before face detection / blur analysis.
  analysisMaxEdgePx: 1024,
  processedMaxEdgePx: 2048,
  thumbnailEdgePx: 400,
  // sharp decompression-bomb guard (~100MP).
  maxInputPixels: 100_000_000,
} as const;

export const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/heic', 'image/heif'] as const;
export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];
