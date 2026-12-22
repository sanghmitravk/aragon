import { vi } from 'vitest';

/** In-memory stand-in for src/lib/s3.ts. */
export function createFakeS3() {
  const objects = new Map<string, Buffer>();
  return {
    objects,
    module: {
      imageKeys: (photoSetId: string, imageId: string) => {
        const base = `sets/${photoSetId}/${imageId}`;
        return { original: `${base}/original`, processed: `${base}/processed.jpg`, thumbnail: `${base}/thumb.webp` };
      },
      presignUpload: vi.fn(async ({ key, contentType }: { key: string; contentType: string }) => ({
        url: 'https://s3.test/bucket',
        fields: { key, 'Content-Type': contentType, Policy: 'p', 'X-Amz-Signature': 's' },
      })),
      headObject: vi.fn(async (key: string) => (objects.has(key) ? { size: objects.get(key)!.length } : null)),
      getObjectBuffer: vi.fn(async (key: string) => {
        const obj = objects.get(key);
        if (!obj) throw new Error(`NoSuchKey ${key}`);
        return obj;
      }),
      putObject: vi.fn(async (key: string, body: Buffer) => {
        objects.set(key, body);
      }),
      deleteObjects: vi.fn(async (keys: string[]) => {
        keys.forEach((k) => objects.delete(k));
      }),
      signedGetUrl: vi.fn(async (key: string) => `https://s3.test/bucket/${key}?sig=1`),
    },
  };
}
