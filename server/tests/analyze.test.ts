import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { analyzeImage } from '../src/worker/analyze.js';
import { getFixtures, type FixtureName, type Fixtures } from './fixtures.js';

let fx: Fixtures;
beforeAll(async () => {
  fx = await getFixtures();
});

const cases: [FixtureName, string | null][] = [
  ['portrait', null],
  ['portraitB', null],
  ['group', 'MULTIPLE_FACES'],
  ['blurry', 'BLURRY'],
  ['veryBlurry', 'BLURRY'],
  ['faceTooSmall', 'FACE_TOO_SMALL'],
  ['noFace', 'NO_FACE'],
  ['lowResolution', 'RESOLUTION_TOO_LOW'],
  ['tinyFile', 'FILE_TOO_SMALL'],
  ['fakeJpeg', 'UNSUPPORTED_FORMAT'],
];

describe('analyzeImage (full per-image pipeline)', () => {
  it.each(cases)('%s -> %s', async (name, expected) => {
    const result = await analyzeImage(fx[name]!);
    expect(result.rejection?.reason ?? null).toBe(expected);
  });

  it('converts HEIC and accepts a good portrait', async (ctx) => {
    if (!fx.heic) ctx.skip();
    const result = await analyzeImage(fx.heic!);
    expect(result.format).toBe('heic');
    expect(result.rejection).toBeNull();
    expect((await sharp(result.decoded!.processed).metadata()).format).toBe('jpeg');
  });

  it('strips metadata and bakes in EXIF orientation', async () => {
    const withExif = await sharp(fx.portrait!)
      .withMetadata({ orientation: 6, exif: { IFD0: { Copyright: 'secret-gps-owner' } } })
      .jpeg()
      .toBuffer();
    const { decoded } = await analyzeImage(withExif);
    const meta = await sharp(decoded!.processed).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(decoded!.processed.includes(Buffer.from('secret-gps-owner'))).toBe(false);
  });

  it('produces thumbnails for rejected-but-decodable images', async () => {
    const result = await analyzeImage(fx.group!);
    expect(result.rejection?.reason).toBe('MULTIPLE_FACES');
    expect((await sharp(result.decoded!.thumbnail).metadata()).format).toBe('webp');
  });
});
