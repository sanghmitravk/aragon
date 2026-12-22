import { createRequire } from 'node:module';
import path from 'node:path';
import * as faceapi from '@vladmandic/face-api';

const require = createRequire(import.meta.url);
const MODEL_DIR = path.join(path.dirname(require.resolve('@vladmandic/face-api/package.json')), 'model');

let loading: Promise<void> | null = null;

/** Loads the SSD MobileNet v1 detector once per process. */
export function loadFaceModel(): Promise<void> {
  if (!loading) {
    loading = faceapi.nets.ssdMobilenetv1.loadFromDisk(MODEL_DIR);
  }
  return loading;
}

export interface DetectedFace {
  score: number;
  box: { x: number; y: number; width: number; height: number };
}

/** Runs face detection on raw RGB pixels. */
export async function detectFaces(
  rgb: Buffer,
  width: number,
  height: number,
  minScore: number,
): Promise<DetectedFace[]> {
  await loadFaceModel();
  const input = faceapi.tf.tensor3d(new Uint8Array(rgb), [height, width, 3], 'int32');
  try {
    const detections = await faceapi.detectAllFaces(
      input as unknown as faceapi.TNetInput,
      new faceapi.SsdMobilenetv1Options({ minConfidence: minScore, maxResults: 20 }),
    );
    return detections.map((d) => ({
      score: d.score,
      box: { x: d.box.x, y: d.box.y, width: d.box.width, height: d.box.height },
    }));
  } finally {
    input.dispose();
  }
}
