export type ImageStatus = 'PENDING_UPLOAD' | 'PROCESSING' | 'ACCEPTED' | 'REJECTED' | 'FAILED';

export type RejectionReason =
  | 'UNSUPPORTED_FORMAT'
  | 'FILE_TOO_SMALL'
  | 'RESOLUTION_TOO_LOW'
  | 'BLURRY'
  | 'NO_FACE'
  | 'FACE_TOO_SMALL'
  | 'MULTIPLE_FACES'
  | 'TOO_SIMILAR'
  | 'DUPLICATE';

export interface ServerImage {
  id: string;
  photoSetId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: ImageStatus;
  rejection: { reason: RejectionReason; label: string; message: string } | null;
  width: number | null;
  height: number | null;
  thumbnailUrl: string | null;
  imageUrl: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface PhotoSet {
  id: string;
  createdAt: string;
  limits: { maxImages: number; minAccepted: number; maxBytes: number };
  counts: Record<ImageStatus, number>;
  images: ServerImage[];
}

export interface PresignedUpload {
  imageId: string;
  filename: string;
  upload: { url: string; fields: Record<string, string> };
}
