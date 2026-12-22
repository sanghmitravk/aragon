/**
 * Runs the validation pipeline on local files and prints the verdict and metrics.
 * Useful for tuning thresholds:  npx tsx scripts/analyze.ts ~/Pictures/*.jpg
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { analyzeImage } from '../src/worker/analyze.js';

for (const file of process.argv.slice(2)) {
  const result = await analyzeImage(await readFile(file));
  console.log(
    path.basename(file).padEnd(32),
    (result.rejection?.reason ?? 'ACCEPTED').padEnd(20),
    JSON.stringify(result.metrics),
  );
}
