import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost, type PresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

export const s3 = new S3Client({
  region: env.AWS_REGION,
  endpoint: env.S3_ENDPOINT,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials:
    env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY
      ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY }
      : undefined,
});

const Bucket = env.S3_BUCKET;

export const imageKeys = (photoSetId: string, imageId: string) => {
  const base = `sets/${photoSetId}/${imageId}`;
  return {
    original: `${base}/original`,
    processed: `${base}/processed.jpg`,
    thumbnail: `${base}/thumb.webp`,
  };
};

export function presignUpload(params: {
  key: string;
  contentType: string;
  maxBytes: number;
}): Promise<PresignedPost> {
  return createPresignedPost(s3, {
    Bucket,
    Key: params.key,
    Conditions: [
      ['content-length-range', 1, params.maxBytes],
      ['eq', '$Content-Type', params.contentType],
    ],
    Fields: { 'Content-Type': params.contentType },
    Expires: 600,
  });
}

export async function headObject(key: string): Promise<{ size: number } | null> {
  try {
    const res = await s3.send(new HeadObjectCommand({ Bucket, Key: key }));
    return { size: res.ContentLength ?? 0 };
  } catch (err) {
    if (err instanceof NotFound || (err as { name?: string }).name === 'NotFound') return null;
    throw err;
  }
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  const res = await s3.send(new GetObjectCommand({ Bucket, Key: key }));
  if (!res.Body) throw new Error(`Empty body for ${key}`);
  return Buffer.from(await res.Body.transformToByteArray());
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  await s3.send(
    new PutObjectCommand({
      Bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'private, max-age=31536000, immutable',
    }),
  );
}

export async function deleteObjects(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await s3.send(
    new DeleteObjectsCommand({
      Bucket,
      Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
    }),
  );
}

export function signedGetUrl(key: string): Promise<string> {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: key }), {
    expiresIn: env.SIGNED_URL_TTL_SECONDS,
  });
}
