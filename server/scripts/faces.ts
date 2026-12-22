/** Prints detected face boxes for local files:  npx tsx scripts/faces.ts photo.jpg */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { detectFaces } from '../src/lib/faceModel.js';

for (const file of process.argv.slice(2)) {
  const { data, info } = await sharp(await readFile(file))
    .rotate()
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const faces = await detectFaces(data, info.width, info.height, 0.3);
  console.log(path.basename(file), `${info.width}x${info.height}`);
  for (const f of faces) {
    const b = f.box;
    console.log(
      `  score=${f.score.toFixed(2)} x=${b.x.toFixed(0)} y=${b.y.toFixed(0)} w=${b.width.toFixed(0)} h=${b.height.toFixed(0)}`,
    );
  }
}
