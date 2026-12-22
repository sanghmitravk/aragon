import { randomUUID } from 'node:crypto';
import { ImageStatus } from '@prisma/client';
import { HttpError, notFound } from '../api/errors.js';
import type { CreateUploadsBody } from '../api/schemas.js';
import { imageSelect, serializeImage } from '../api/serializers.js';
import { env } from '../config/env.js';
import { ALLOWED_MIME_TYPES } from '../config/validation.js';
import { prisma } from '../lib/db.js';
import { logger } from '../lib/logger.js';
import { enqueueProcessImage } from '../lib/queue.js';
import { deleteObjects, headObject, imageKeys, presignUpload } from '../lib/s3.js';

export const MIN_ACCEPTED_IMAGES = 6;

/** Images that occupy one of the set's slots. Rejected/failed ones can be replaced. */
const SLOT_STATUSES: ImageStatus[] = [
  ImageStatus.PENDING_UPLOAD,
  ImageStatus.PROCESSING,
  ImageStatus.ACCEPTED,
];

const HEIC_EXT = /\.(heic|heif)$/i;
const JPEG_EXT = /\.jpe?g$/i;

/** Browsers often send an empty or generic MIME type for HEIC; fall back to the extension. */
function resolveMimeType(filename: string, declared: string): string {
  if ((ALLOWED_MIME_TYPES as readonly string[]).includes(declared)) return declared;
  if (declared === '' || declared === 'application/octet-stream') {
    if (HEIC_EXT.test(filename)) return 'image/heic';
    if (JPEG_EXT.test(filename)) return 'image/jpeg';
    if (/\.png$/i.test(filename)) return 'image/png';
  }
  throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', `${filename}: only JPG, PNG and HEIC are allowed`);
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'image';
  // eslint-disable-next-line no-control-regex
  return base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').slice(0, 255) || 'image';
}

export async function createPhotoSet() {
  return prisma.photoSet.create({ data: {}, select: { id: true, createdAt: true } });
}

export async function getPhotoSet(photoSetId: string) {
  const set = await prisma.photoSet.findUnique({
    where: { id: photoSetId },
    select: { id: true, createdAt: true },
  });
  if (!set) throw notFound('Photo set');

  const [rows, grouped] = await Promise.all([
    prisma.image.findMany({
      where: { photoSetId, deletedAt: null, status: { not: ImageStatus.PENDING_UPLOAD } },
      select: imageSelect,
      orderBy: { createdAt: 'asc' },
    }),
    prisma.image.groupBy({
      by: ['status'],
      where: { photoSetId, deletedAt: null },
      _count: { _all: true },
    }),
  ]);

  const counts = Object.fromEntries(Object.values(ImageStatus).map((s) => [s, 0])) as Record<
    ImageStatus,
    number
  >;
  for (const g of grouped) counts[g.status] = g._count._all;

  return {
    id: set.id,
    createdAt: set.createdAt.toISOString(),
    limits: { maxImages: env.MAX_IMAGES_PER_SET, minAccepted: MIN_ACCEPTED_IMAGES, maxBytes: env.MAX_UPLOAD_BYTES },
    counts,
    images: await Promise.all(rows.map(serializeImage)),
  };
}

export async function createUploads(photoSetId: string, body: CreateUploadsBody) {
  const files = body.files.map((f) => {
    if (f.size > env.MAX_UPLOAD_BYTES) {
      throw new HttpError(413, 'FILE_TOO_LARGE', `${f.filename} exceeds the ${Math.round(env.MAX_UPLOAD_BYTES / 1024 / 1024)}MB limit`);
    }
    return {
      id: randomUUID(),
      filename: sanitizeFilename(f.filename),
      size: f.size,
      mimeType: resolveMimeType(f.filename, f.mimeType),
    };
  });

  const created = await prisma.$transaction(async (tx) => {
    // Serialise slot accounting per set so concurrent batches can't exceed the limit.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${photoSetId}))`;

    const set = await tx.photoSet.findUnique({ where: { id: photoSetId }, select: { id: true } });
    if (!set) throw notFound('Photo set');

    const used = await tx.image.count({
      where: { photoSetId, deletedAt: null, status: { in: SLOT_STATUSES } },
    });
    const remaining = env.MAX_IMAGES_PER_SET - used;
    if (files.length > remaining) {
      throw new HttpError(
        409,
        'IMAGE_LIMIT_REACHED',
        remaining <= 0
          ? `You can upload at most ${env.MAX_IMAGES_PER_SET} photos. Delete one to upload another.`
          : `You can upload ${remaining} more photo${remaining === 1 ? '' : 's'}.`,
        { remaining: Math.max(remaining, 0) },
      );
    }

    await tx.image.createMany({
      data: files.map((f) => ({
        id: f.id,
        photoSetId,
        originalFilename: f.filename,
        mimeType: f.mimeType,
        sizeBytes: f.size,
        s3KeyOriginal: imageKeys(photoSetId, f.id).original,
        status: ImageStatus.PENDING_UPLOAD,
      })),
    });
    return files;
  });

  const uploads = await Promise.all(
    created.map(async (f) => ({
      imageId: f.id,
      filename: f.filename,
      upload: await presignUpload({
        key: imageKeys(photoSetId, f.id).original,
        contentType: f.mimeType,
        maxBytes: env.MAX_UPLOAD_BYTES,
      }),
    })),
  );
  return { uploads };
}

async function findLiveImage(imageId: string) {
  const image = await prisma.image.findFirst({
    where: { id: imageId, deletedAt: null },
    select: { ...imageSelect, s3KeyOriginal: true },
  });
  if (!image) throw notFound('Image');
  return image;
}

export async function completeUpload(imageId: string) {
  const image = await findLiveImage(imageId);

  if (image.status === ImageStatus.PENDING_UPLOAD) {
    const head = await headObject(image.s3KeyOriginal);
    if (!head) {
      throw new HttpError(409, 'UPLOAD_NOT_FOUND', 'The file has not been uploaded to storage yet');
    }
    const { count } = await prisma.image.updateMany({
      where: { id: imageId, status: ImageStatus.PENDING_UPLOAD },
      data: { status: ImageStatus.PROCESSING, sizeBytes: head.size },
    });
    if (count === 1) await enqueueProcessImage(imageId);
  }

  return getImage(imageId);
}

export async function getImage(imageId: string) {
  const image = await prisma.image.findFirst({
    where: { id: imageId, deletedAt: null },
    select: imageSelect,
  });
  if (!image) throw notFound('Image');
  return serializeImage(image);
}

export async function deleteImage(imageId: string) {
  const image = await prisma.image.findFirst({
    where: { id: imageId, deletedAt: null },
    select: { id: true, s3KeyOriginal: true, s3KeyProcessed: true, s3KeyThumb: true },
  });
  if (!image) throw notFound('Image');

  await prisma.image.update({ where: { id: imageId }, data: { deletedAt: new Date() } });

  const keys = [image.s3KeyOriginal, image.s3KeyProcessed, image.s3KeyThumb].filter(
    (k): k is string => Boolean(k),
  );
  deleteObjects(keys).catch((err) => logger.error({ err, imageId }, 'Failed to delete S3 objects'));
}
