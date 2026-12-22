import { ImageStatus, Prisma } from '@prisma/client';
import { validationConfig } from '../config/validation.js';
import { ImageRejection } from '../domain/rejections.js';
import { prisma } from '../lib/db.js';
import { logger } from '../lib/logger.js';
import { deleteObjects, getObjectBuffer, imageKeys, putObject } from '../lib/s3.js';
import { sha256 } from '../validators/similarity.js';
import { analyzeImage } from './analyze.js';

interface SimilarMatch {
  id: string;
  exact: boolean;
  distance: number;
}

export async function processImage(imageId: string): Promise<void> {
  const image = await prisma.image.findUnique({
    where: { id: imageId },
    select: { id: true, photoSetId: true, status: true, deletedAt: true, s3KeyOriginal: true },
  });
  if (!image || image.deletedAt || image.status !== ImageStatus.PROCESSING) {
    logger.info({ imageId, status: image?.status }, 'Skipping job: image not processable');
    return;
  }

  const started = Date.now();
  const original = await getObjectBuffer(image.s3KeyOriginal);
  const hash = sha256(original);
  const analysis = await analyzeImage(original);
  const keys = imageKeys(image.photoSetId, image.id);

  const { decoded } = analysis;
  if (decoded) {
    await Promise.all([
      putObject(keys.processed, decoded.processed, 'image/jpeg'),
      putObject(keys.thumbnail, decoded.thumbnail, 'image/webp'),
    ]);
  }

  let rejection = analysis.rejection;
  let similarToImageId: string | null = null;

  const finalized = await prisma.$transaction(async (tx) => {
    // Serialises the similarity check + accept per set so two near-identical photos
    // processed concurrently can't both be accepted.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${image.photoSetId}))`;

    if (!rejection && analysis.phash !== undefined) {
      const [match] = await tx.$queryRaw<SimilarMatch[]>`
        SELECT id::text AS id,
               (sha256 = ${hash}) AS exact,
               bit_count((phash # ${analysis.phash})::bit(64))::int AS distance
        FROM images
        WHERE photo_set_id = ${image.photoSetId}::uuid
          AND status = 'ACCEPTED'
          AND deleted_at IS NULL
          AND id <> ${image.id}::uuid
          AND (sha256 = ${hash}
               OR bit_count((phash # ${analysis.phash})::bit(64)) <= ${validationConfig.similarityMaxHamming})
        ORDER BY exact DESC, distance ASC
        LIMIT 1`;
      if (match) {
        similarToImageId = match.id;
        rejection = new ImageRejection(match.exact ? 'DUPLICATE' : 'TOO_SIMILAR', {
          similarToImageId: match.id,
          hammingDistance: match.distance,
        });
        Object.assign(analysis.metrics, rejection.details);
      }
    }

    const { count } = await tx.image.updateMany({
      where: { id: image.id, deletedAt: null, status: ImageStatus.PROCESSING },
      data: {
        status: rejection ? ImageStatus.REJECTED : ImageStatus.ACCEPTED,
        rejectionReason: rejection?.reason ?? null,
        rejectionMessage: rejection?.message ?? null,
        sha256: hash,
        phash: analysis.phash ?? null,
        width: decoded?.width ?? null,
        height: decoded?.height ?? null,
        s3KeyProcessed: decoded ? keys.processed : null,
        s3KeyThumb: decoded ? keys.thumbnail : null,
        similarToImageId,
        metrics: analysis.metrics as Prisma.InputJsonValue,
        processedAt: new Date(),
      },
    });
    return count === 1;
  });

  if (!finalized && decoded) {
    // Deleted while processing; don't leave orphaned derivatives behind.
    await deleteObjects([keys.processed, keys.thumbnail]);
  }

  logger.info(
    {
      imageId,
      status: rejection ? 'REJECTED' : 'ACCEPTED',
      reason: rejection?.reason,
      metrics: analysis.metrics,
      ms: Date.now() - started,
    },
    'Image processed',
  );
}

export async function markFailed(imageId: string, err: unknown): Promise<void> {
  await prisma.image.updateMany({
    where: { id: imageId, status: ImageStatus.PROCESSING },
    data: {
      status: ImageStatus.FAILED,
      rejectionMessage: "We couldn't process this photo. Please try uploading it again.",
      metrics: { error: err instanceof Error ? err.message : String(err) },
      processedAt: new Date(),
    },
  });
}
