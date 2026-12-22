/**
 * Builds validator fixtures from the sample photos shipped with @vladmandic/face-api,
 * so the repo doesn't need to commit personal photos.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { detectFaces } from '../src/lib/faceModel.js';

const require = createRequire(import.meta.url);
const SAMPLES = path.join(path.dirname(require.resolve('@vladmandic/face-api/package.json')), 'demo');
export const OUT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'generated');

export type FixtureName =
  | 'group'
  | 'portrait'
  | 'portraitB'
  | 'nearDuplicate'
  | 'blurry'
  | 'veryBlurry'
  | 'faceTooSmall'
  | 'lowResolution'
  | 'tinyFile'
  | 'noFace'
  | 'fakeJpeg'
  | 'heic';

export type Fixtures = Partial<Record<FixtureName, Buffer>>;

const PORTRAIT_SIDE = 580;

/**
 * Native-resolution square crop around the right-most face of a group photo
 * (in samples 1 and 2 that face has enough clearance to exclude the others).
 */
async function portraitFrom(sample: string): Promise<Buffer> {
  const src = await readFile(path.join(SAMPLES, sample));
  const { data, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const faces = await detectFaces(data, info.width, info.height, 0.5);
  const face = faces.sort((a, b) => b.box.x - a.box.x)[0];
  if (!face) throw new Error(`No face found in ${sample}`);

  const cx = face.box.x + face.box.width / 2;
  const cy = face.box.y + face.box.height / 2;
  const left = Math.max(0, Math.min(info.width - PORTRAIT_SIDE, Math.round(cx - PORTRAIT_SIDE / 2)));
  const top = Math.max(0, Math.min(info.height - PORTRAIT_SIDE, Math.round(cy - PORTRAIT_SIDE / 2)));
  return sharp(src)
    .extract({ left, top, width: PORTRAIT_SIDE, height: PORTRAIT_SIDE })
    .jpeg({ quality: 92 })
    .toBuffer();
}

/** Region of sample6 below everyone's faces (clothes, sofa). */
async function backgroundCrop(): Promise<Buffer> {
  return sharp(await readFile(path.join(SAMPLES, 'sample6.jpg')))
    .extract({ left: 1300, top: 900, width: 620, height: 637 })
    .jpeg({ quality: 92 })
    .toBuffer();
}

async function build(): Promise<Fixtures> {
  const fx: Fixtures = {};
  fx.group = await readFile(path.join(SAMPLES, 'sample6.jpg'));
  fx.portrait = await portraitFrom('sample1.jpg');
  fx.portraitB = await portraitFrom('sample2.jpg');

  fx.nearDuplicate = await sharp(fx.portrait)
    .modulate({ brightness: 1.04 })
    .jpeg({ quality: 80 })
    .toBuffer();

  fx.blurry = await sharp(fx.portrait).blur(2).jpeg({ quality: 92 }).toBuffer();
  fx.veryBlurry = await sharp(fx.portrait).blur(6).jpeg({ quality: 92 }).toBuffer();

  fx.noFace = await backgroundCrop();

  const small = await sharp(fx.portrait).resize(400, 400).toBuffer();
  fx.faceTooSmall = await sharp(fx.noFace)
    .resize(1600, 1600)
    .composite([{ input: small, left: 600, top: 300 }])
    .jpeg({ quality: 92 })
    .toBuffer();

  fx.lowResolution = await sharp(fx.portrait).resize(320, 320).png().toBuffer();
  fx.tinyFile = await sharp(fx.portrait).resize(64, 64).jpeg({ quality: 50 }).toBuffer();

  // A Windows executable header with a .jpg name.
  fx.fakeJpeg = Buffer.concat([Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'binary'), Buffer.alloc(64 * 1024, 7)]);

  // macOS can encode HEIC with `sips`; elsewhere the HEIC test is skipped.
  if (process.platform === 'darwin') {
    await mkdir(OUT_DIR, { recursive: true });
    const jpg = path.join(OUT_DIR, 'portrait.jpg');
    const heic = path.join(OUT_DIR, 'portrait.heic');
    await writeFile(jpg, fx.portraitB);
    try {
      execFileSync('sips', ['-s', 'format', 'heic', jpg, '--out', heic], { stdio: 'ignore' });
      if (existsSync(heic)) fx.heic = await readFile(heic);
    } catch {
      // sips unavailable
    }
  }
  return fx;
}

let cached: Promise<Fixtures> | null = null;
export const getFixtures = () => (cached ??= build());

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const fx = await getFixtures();
  await mkdir(OUT_DIR, { recursive: true });
  for (const [name, buf] of Object.entries(fx)) {
    const ext = name === 'heic' ? 'heic' : name === 'lowResolution' ? 'png' : 'jpg';
    await writeFile(path.join(OUT_DIR, `${name}.${ext}`), buf);
  }
  console.log(`Wrote ${Object.keys(fx).length} fixtures to ${OUT_DIR}`);
}
