import type { RejectionReason } from '@prisma/client';

export const REJECTION_COPY: Record<RejectionReason, { label: string; message: string }> = {
  UNSUPPORTED_FORMAT: {
    label: 'Unsupported file format',
    message: 'This file is not a valid JPG, PNG or HEIC image. Please upload a supported format.',
  },
  FILE_TOO_SMALL: {
    label: 'File is too small',
    message: 'This image file is too small to be a high-quality photo. Please upload the original.',
  },
  RESOLUTION_TOO_LOW: {
    label: 'Resolution is too low',
    message: 'This image resolution is too low. Please upload a photo that is at least 512px on each side.',
  },
  BLURRY: {
    label: 'Blurry face detected',
    message: 'We detected a blurry face. Please ensure the face is in focus.',
  },
  NO_FACE: {
    label: 'No face detected',
    message: "We couldn't find a face in this photo. Please upload a photo where your face is clearly visible.",
  },
  FACE_TOO_SMALL: {
    label: 'Face is too far away',
    message: 'Face is too far from the camera. Please ensure the face is at a appropriate distance.',
  },
  MULTIPLE_FACES: {
    label: 'Multiple faces detected',
    message: 'We detected more than one face. Please upload photos where only you are visible.',
  },
  TOO_SIMILAR: {
    label: 'Too similar to another upload',
    message:
      "You've already uploaded images similar to this photo. Our AI suggests uploading a diversity of photos with different backgrounds, lighting, and clothing.",
  },
  DUPLICATE: {
    label: 'Too similar to another upload',
    message: "You've already uploaded this exact photo. Please choose a different one.",
  },
};

export class ImageRejection extends Error {
  constructor(
    public readonly reason: RejectionReason,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(REJECTION_COPY[reason].message);
    this.name = 'ImageRejection';
  }
}
