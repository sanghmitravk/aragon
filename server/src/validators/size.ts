import { validationConfig } from '../config/validation.js';
import { ImageRejection } from '../domain/rejections.js';

export function assertFileSize(bytes: number, minBytes = validationConfig.minFileBytes): void {
  if (bytes < minBytes) {
    throw new ImageRejection('FILE_TOO_SMALL', { bytes, minBytes });
  }
}

export function assertResolution(
  width: number,
  height: number,
  minShortSide = validationConfig.minShortSidePx,
): void {
  if (Math.min(width, height) < minShortSide) {
    throw new ImageRejection('RESOLUTION_TOO_LOW', { width, height, minShortSide });
  }
}
