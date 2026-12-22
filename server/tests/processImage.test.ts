import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getFixtures, type Fixtures } from './fixtures.js';
import { createFakeS3 } from './helpers.js';

const s3 = createFakeS3();
vi.mock('../src/lib/s3.js', () => s3.module);

const { prisma } = await import('../src/lib/db.js');
const { processImage, markFailed } = await import('../src/worker/processImage.js');

let fx: Fixtures;
let setId: string;

async function seed(name: string, buffer: Buffer) {
  const image = await prisma.image.create({
    data: {
      photoSetId: setId,
      originalFilename: name,
      mimeType: 'image/jpeg',
      sizeBytes: buffer.length,
      s3KeyOriginal: 'pending',
      status: 'PROCESSING',
    },
  });
  const key = s3.module.imageKeys(setId, image.id).original;
  await prisma.image.update({ where: { id: image.id }, data: { s3KeyOriginal: key } });
  s3.objects.set(key, buffer);
  return image.id;
}

const statusOf = (id: string) =>
  prisma.image.findUniqueOrThrow({
    where: { id },
    select: { status: true, rejectionReason: true, s3KeyThumb: true, phash: true, sha256: true, similarToImageId: true },
  });

beforeAll(async () => {
  fx = await getFixtures();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE images, photo_sets CASCADE');
  s3.objects.clear();
  setId = (await prisma.photoSet.create({ data: {} })).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('processImage job', () => {
  it('accepts a good photo and stores derivatives + hashes', async () => {
    const id = await seed('portrait.jpg', fx.portrait!);
    await processImage(id);
    const row = await statusOf(id);
    expect(row).toMatchObject({ status: 'ACCEPTED', rejectionReason: null });
    expect(row.phash).not.toBeNull();
    expect(row.sha256).toHaveLength(64);
    expect(s3.objects.has(row.s3KeyThumb!)).toBe(true);
  });

  it('rejects with the validator reason', async () => {
    const id = await seed('group.jpg', fx.group!);
    await processImage(id);
    expect(await statusOf(id)).toMatchObject({ status: 'REJECTED', rejectionReason: 'MULTIPLE_FACES' });
  });

  it('rejects exact duplicates and near-duplicates of accepted photos', async () => {
    const first = await seed('portrait.jpg', fx.portrait!);
    await processImage(first);

    const exact = await seed('copy.jpg', fx.portrait!);
    const near = await seed('near.jpg', fx.nearDuplicate!);
    await processImage(exact);
    await processImage(near);

    expect(await statusOf(exact)).toMatchObject({ rejectionReason: 'DUPLICATE', similarToImageId: first });
    expect(await statusOf(near)).toMatchObject({ rejectionReason: 'TOO_SIMILAR', similarToImageId: first });
  });

  it('accepts only one of two near-duplicates processed concurrently', async () => {
    const a = await seed('a.jpg', fx.portrait!);
    const b = await seed('b.jpg', fx.nearDuplicate!);
    await Promise.all([processImage(a), processImage(b)]);
    const statuses = [(await statusOf(a)).status, (await statusOf(b)).status].sort();
    expect(statuses).toEqual(['ACCEPTED', 'REJECTED']);
  });

  it('is a no-op for deleted or already-processed images', async () => {
    const id = await seed('portrait.jpg', fx.portrait!);
    await prisma.image.update({ where: { id }, data: { deletedAt: new Date() } });
    await processImage(id);
    expect((await statusOf(id)).status).toBe('PROCESSING');
    expect(s3.module.getObjectBuffer).not.toHaveBeenCalledWith(expect.stringContaining(id));
  });

  it('marks an image FAILED after retries are exhausted', async () => {
    const id = await seed('portrait.jpg', fx.portrait!);
    await markFailed(id, new Error('boom'));
    expect((await statusOf(id)).status).toBe('FAILED');
  });
});
