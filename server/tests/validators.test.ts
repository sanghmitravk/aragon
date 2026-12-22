import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { ImageRejection } from '../src/domain/rejections.js';
import { assertNotBlurry, laplacianVariance } from '../src/validators/blur.js';
import { assertSingleLargeFace } from '../src/validators/faces.js';
import { detectFormat } from '../src/validators/format.js';
import { dHash, hammingDistance, sha256 } from '../src/validators/similarity.js';
import { assertFileSize, assertResolution } from '../src/validators/size.js';
import { getFixtures, type Fixtures } from './fixtures.js';

const rejectionOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    if (err instanceof ImageRejection) return err.reason;
    throw err;
  }
  return null;
};

let fx: Fixtures;
beforeAll(async () => {
  fx = await getFixtures();
});

describe('format (magic bytes)', () => {
  it('detects JPEG, PNG and HEIC from content', async () => {
    expect(await detectFormat(fx.portrait!)).toBe('jpeg');
    expect(await detectFormat(fx.lowResolution!)).toBe('png');
    if (fx.heic) expect(await detectFormat(fx.heic)).toBe('heic');
  });

  it('rejects a disguised executable and a GIF', async () => {
    await expect(detectFormat(fx.fakeJpeg!)).rejects.toMatchObject({ reason: 'UNSUPPORTED_FORMAT' });
    const gif = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#000' } }).gif().toBuffer();
    await expect(detectFormat(gif)).rejects.toMatchObject({ reason: 'UNSUPPORTED_FORMAT' });
  });
});

describe('size and resolution', () => {
  it('rejects tiny files', () => {
    expect(rejectionOf(() => assertFileSize(500, 10_240))).toBe('FILE_TOO_SMALL');
    expect(rejectionOf(() => assertFileSize(20_000, 10_240))).toBeNull();
  });

  it('rejects when the shortest side is below the minimum', () => {
    expect(rejectionOf(() => assertResolution(4000, 400, 512))).toBe('RESOLUTION_TOO_LOW');
    expect(rejectionOf(() => assertResolution(512, 900, 512))).toBeNull();
  });
});

describe('blur (variance of Laplacian)', () => {
  it('is zero for a flat image and high for sharp edges', () => {
    const flat = new Uint8Array(64 * 64).fill(128);
    const checker = new Uint8Array(64 * 64).map((_, i) => (((i % 64) + Math.floor(i / 64)) % 2 ? 255 : 0));
    expect(laplacianVariance(flat, 64, 64)).toBe(0);
    expect(laplacianVariance(checker, 64, 64)).toBeGreaterThan(10_000);
  });

  it('applies the threshold', () => {
    expect(rejectionOf(() => assertNotBlurry(5, 15))).toBe('BLURRY');
    expect(rejectionOf(() => assertNotBlurry(40, 15))).toBeNull();
  });
});

describe('faces rule', () => {
  const face = (w: number, h: number, score = 0.9) => ({ score, box: { x: 10, y: 10, width: w, height: h } });

  it('requires exactly one face', () => {
    expect(rejectionOf(() => assertSingleLargeFace([], 1000, 1000))).toBe('NO_FACE');
    expect(rejectionOf(() => assertSingleLargeFace([face(300, 300), face(250, 250)], 1000, 1000))).toBe(
      'MULTIPLE_FACES',
    );
  });

  it('rejects a face that covers too little of the frame', () => {
    expect(rejectionOf(() => assertSingleLargeFace([face(100, 120)], 1000, 1000, 0.05))).toBe('FACE_TOO_SMALL');
    expect(assertSingleLargeFace([face(300, 350)], 1000, 1000, 0.05).areaRatio).toBeCloseTo(0.105);
  });
});

describe('similarity', () => {
  it('hashes near-duplicates close together and different photos far apart', async () => {
    const [a, nearDup, other] = await Promise.all([dHash(fx.portrait!), dHash(fx.nearDuplicate!), dHash(fx.portraitB!)]);
    expect(hammingDistance(a, nearDup)).toBeLessThanOrEqual(10);
    expect(hammingDistance(a, other)).toBeGreaterThan(10);
  });

  it('fits a signed 64-bit Postgres BIGINT', async () => {
    const h = await dHash(fx.group!);
    expect(h).toBeGreaterThanOrEqual(-(2n ** 63n));
    expect(h).toBeLessThan(2n ** 63n);
  });

  it('hamming distance counts differing bits', () => {
    expect(hammingDistance(0n, 0n)).toBe(0);
    expect(hammingDistance(0b1011n, 0b0001n)).toBe(2);
    expect(hammingDistance(-1n, 0n)).toBe(64);
  });

  it('sha256 identifies exact duplicates', () => {
    expect(sha256(fx.portrait!)).toBe(sha256(Buffer.from(fx.portrait!)));
    expect(sha256(fx.portrait!)).not.toBe(sha256(fx.nearDuplicate!));
  });
});
