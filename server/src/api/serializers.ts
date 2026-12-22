import type { Image } from '@prisma/client';
import { REJECTION_COPY } from '../domain/rejections.js';
import { signedGetUrl } from '../lib/s3.js';

export type ImageRow = Pick<
  Image,
  | 'id'
  | 'photoSetId'
  | 'originalFilename'
  | 'mimeType'
  | 'sizeBytes'
  | 'status'
  | 'rejectionReason'
  | 'rejectionMessage'
  | 'width'
  | 'height'
  | 's3KeyThumb'
  | 's3KeyProcessed'
  | 'createdAt'
  | 'processedAt'
>;

export const imageSelect = {
  id: true,
  photoSetId: true,
  originalFilename: true,
  mimeType: true,
  sizeBytes: true,
  status: true,
  rejectionReason: true,
  rejectionMessage: true,
  width: true,
  height: true,
  s3KeyThumb: true,
  s3KeyProcessed: true,
  createdAt: true,
  processedAt: true,
} as const satisfies Record<keyof ImageRow, true>;

export async function serializeImage(row: ImageRow) {
  return {
    id: row.id,
    photoSetId: row.photoSetId,
    filename: row.originalFilename,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    status: row.status,
    rejection: row.rejectionReason
      ? {
          reason: row.rejectionReason,
          label: REJECTION_COPY[row.rejectionReason].label,
          message: row.rejectionMessage ?? REJECTION_COPY[row.rejectionReason].message,
        }
      : null,
    width: row.width,
    height: row.height,
    thumbnailUrl: row.s3KeyThumb ? await signedGetUrl(row.s3KeyThumb) : null,
    imageUrl: row.s3KeyProcessed ? await signedGetUrl(row.s3KeyProcessed) : null,
    createdAt: row.createdAt.toISOString(),
    processedAt: row.processedAt?.toISOString() ?? null,
  };
}

export type SerializedImage = Awaited<ReturnType<typeof serializeImage>>;
