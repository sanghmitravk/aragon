/** Prints face blur scores for increasing Gaussian blur:  npx tsx scripts/blur-curve.ts photo.jpg */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { detectFaces } from '../src/lib/faceModel.js';
import { blurScore } from '../src/validators/blur.js';
import { faceRegion } from '../src/validators/faces.js';

for (const file of process.argv.slice(2)) {
  const original = await sharp(await readFile(file)).rotate().jpeg({ quality: 92 }).toBuffer();
  const { data, info } = await sharp(original).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const [face] = await detectFaces(data, info.width, info.height, 0.5);
  if (!face) {
    console.log(path.basename(file), 'no face');
    continue;
  }
  const region = faceRegion(face, info.width, info.height);
  const row: string[] = [];
  for (const sigma of [0, 0.8, 1.2, 1.6, 2, 3]) {
    const img = sigma ? await sharp(original).blur(sigma).toBuffer() : original;
    row.push(`σ${sigma}=${(await blurScore(img, region)).toFixed(1)}`);
  }
  console.log(path.basename(file).padEnd(24), `face=${region.width}x${region.height}`, row.join('  '));
}
