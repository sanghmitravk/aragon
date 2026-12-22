import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeS3 } from './helpers.js';

const s3 = createFakeS3();
const enqueued: string[] = [];

vi.mock('../src/lib/s3.js', () => s3.module);
vi.mock('../src/lib/queue.js', () => ({
  enqueueProcessImage: vi.fn(async (id: string) => {
    enqueued.push(id);
  }),
}));

const { createApp } = await import('../src/api/app.js');
const { prisma } = await import('../src/lib/db.js');

const app = createApp();
const api = () => request(app);

async function newSet(): Promise<string> {
  const res = await api().post('/api/v1/photo-sets').expect(201);
  return res.body.id;
}

const jpeg = (filename = 'me.jpg', size = 200_000) => ({ filename, size, mimeType: 'image/jpeg' });

beforeEach(async () => {
  await prisma.$executeRawUnsafe('TRUNCATE images, photo_sets CASCADE');
  s3.objects.clear();
  enqueued.length = 0;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('photo sets', () => {
  it('creates and fetches an empty set', async () => {
    const id = await newSet();
    const res = await api().get(`/api/v1/photo-sets/${id}`).expect(200);
    expect(res.body).toMatchObject({
      id,
      limits: { maxImages: 10, minAccepted: 6 },
      counts: { ACCEPTED: 0, REJECTED: 0, PROCESSING: 0 },
      images: [],
    });
  });

  it('404s for an unknown set and 400s for a malformed id', async () => {
    const missing = await api().get('/api/v1/photo-sets/7d7f6f2e-3a43-4b8f-9a55-7f0d2a2f1b11').expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
    const bad = await api().get('/api/v1/photo-sets/not-a-uuid').expect(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('upload flow', () => {
  it('presigns a batch with server-generated keys', async () => {
    const id = await newSet();
    const res = await api()
      .post(`/api/v1/photo-sets/${id}/images`)
      .send({ files: [jpeg('../../etc/passwd.jpg'), { filename: 'IMG_1.HEIC', size: 3_000_000, mimeType: '' }] })
      .expect(201);

    expect(res.body.uploads).toHaveLength(2);
    const [first, second] = res.body.uploads;
    expect(first.upload.fields.key).toBe(`sets/${id}/${first.imageId}/original`);
    expect(first.filename).toBe('passwd.jpg');
    // HEIC with an empty browser MIME type falls back to the extension.
    expect(second.upload.fields['Content-Type']).toBe('image/heic');
    expect(s3.module.presignUpload).toHaveBeenCalledWith(
      expect.objectContaining({ maxBytes: 120 * 1024 * 1024 }),
    );
  });

  it('rejects unsupported types and oversize files', async () => {
    const id = await newSet();
    const gif = await api()
      .post(`/api/v1/photo-sets/${id}/images`)
      .send({ files: [{ filename: 'a.gif', size: 1000, mimeType: 'image/gif' }] })
      .expect(400);
    expect(gif.body.error.code).toBe('VALIDATION_ERROR');

    const spoofed = await api()
      .post(`/api/v1/photo-sets/${id}/images`)
      .send({ files: [{ filename: 'a.jpg', size: 1000, mimeType: 'application/x-msdownload' }] })
      .expect(415);
    expect(spoofed.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    await api()
      .post(`/api/v1/photo-sets/${id}/images`)
      .send({ files: [jpeg('big.jpg', 500 * 1024 * 1024)] })
      .expect(413);
  });

  it('enforces the per-set image limit', async () => {
    const id = await newSet();
    await api()
      .post(`/api/v1/photo-sets/${id}/images`)
      .send({ files: Array.from({ length: 8 }, (_, i) => jpeg(`${i}.jpg`)) })
      .expect(201);
    const res = await api()
      .post(`/api/v1/photo-sets/${id}/images`)
      .send({ files: [jpeg('a.jpg'), jpeg('b.jpg'), jpeg('c.jpg')] })
      .expect(409);
    expect(res.body.error).toMatchObject({ code: 'IMAGE_LIMIT_REACHED', details: { remaining: 2 } });
  });

  it('completes only after the object exists, then queues it exactly once', async () => {
    const id = await newSet();
    const { body } = await api().post(`/api/v1/photo-sets/${id}/images`).send({ files: [jpeg()] });
    const { imageId, upload } = body.uploads[0];

    const early = await api().post(`/api/v1/images/${imageId}/complete`).expect(409);
    expect(early.body.error.code).toBe('UPLOAD_NOT_FOUND');

    s3.objects.set(upload.fields.key, Buffer.alloc(1234));
    const done = await api().post(`/api/v1/images/${imageId}/complete`).expect(202);
    expect(done.body).toMatchObject({ id: imageId, status: 'PROCESSING', sizeBytes: 1234 });

    await api().post(`/api/v1/images/${imageId}/complete`).expect(202);
    expect(enqueued).toEqual([imageId]);

    const set = await api().get(`/api/v1/photo-sets/${id}`).expect(200);
    expect(set.body.counts.PROCESSING).toBe(1);
    expect(set.body.images).toHaveLength(1);
  });

  it('deletes an image and its stored objects', async () => {
    const id = await newSet();
    const { body } = await api().post(`/api/v1/photo-sets/${id}/images`).send({ files: [jpeg()] });
    const { imageId, upload } = body.uploads[0];
    s3.objects.set(upload.fields.key, Buffer.alloc(10));

    await api().delete(`/api/v1/images/${imageId}`).expect(204);
    await api().get(`/api/v1/images/${imageId}`).expect(404);
    await vi.waitFor(() => expect(s3.objects.size).toBe(0));
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await api().get('/api/v1/nope').expect(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
