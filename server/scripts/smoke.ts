/**
 * End-to-end smoke test against a running API + worker + S3:
 * uploads every generated fixture through the presigned flow and prints each verdict.
 *
 *   npx tsx tests/fixtures.ts && npx tsx scripts/smoke.ts
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.env.API_URL ?? 'http://localhost:4000/api/v1';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'generated');
const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', heic: 'image/heic' };

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${JSON.stringify(json)}`);
  return json as T;
}

const order = ['portrait.jpg', 'nearDuplicate.jpg', 'portraitB.jpg', 'heic.heic'];
const files = (await readdir(DIR))
  .filter((f) => f !== 'portrait.heic')
  .sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));

const set = await call<{ id: string }>('POST', '/photo-sets');
console.log('photo set', set.id);

// Upload in two batches (max 10 per set), accepting the first portrait before its near-duplicate.
const batches = [files.slice(0, 1), files.slice(1, 10)];
for (const batch of batches) {
  const buffers = await Promise.all(batch.map((f) => readFile(path.join(DIR, f))));
  const { uploads } = await call<{
    uploads: { imageId: string; upload: { url: string; fields: Record<string, string> } }[];
  }>('POST', `/photo-sets/${set.id}/images`, {
    files: batch.map((f, i) => ({
      filename: f,
      size: buffers[i]!.length,
      mimeType: MIME[f.split('.').pop()!] ?? '',
    })),
  });

  await Promise.all(
    uploads.map(async (u, i) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(u.upload.fields)) form.append(k, v);
      form.append('file', new Blob([buffers[i]!]), batch[i]);
      const res = await fetch(u.upload.url, { method: 'POST', body: form });
      if (!res.ok) throw new Error(`S3 upload ${batch[i]} -> ${res.status} ${await res.text()}`);
      await call('POST', `/images/${u.imageId}/complete`);
    }),
  );

  for (;;) {
    const s = await call<{ images: { status: string }[] }>('GET', `/photo-sets/${set.id}`);
    if (s.images.every((i) => i.status !== 'PROCESSING')) break;
    await new Promise((r) => setTimeout(r, 500));
  }
}

const final = await call<{
  counts: Record<string, number>;
  images: { filename: string; status: string; rejection: { reason: string } | null; thumbnailUrl: string | null }[];
}>('GET', `/photo-sets/${set.id}`);
for (const img of final.images) {
  console.log(
    img.filename.padEnd(22),
    img.status.padEnd(9),
    (img.rejection?.reason ?? '').padEnd(20),
    img.thumbnailUrl ? 'thumb' : 'no-thumb',
  );
}
console.log('counts', final.counts);
