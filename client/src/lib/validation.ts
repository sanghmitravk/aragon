export const ACCEPT_ATTRIBUTE = '.jpg,.jpeg,.png,.heic,.heif,image/jpeg,image/png,image/heic,image/heif';
export const DEFAULT_MAX_FILE_BYTES = 120 * 1024 * 1024;

const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
};
const ALLOWED_MIME = new Set(Object.values(EXTENSION_TO_MIME));

export type FileCheck =
  | { ok: true; mimeType: string }
  | { ok: false; reason: string };

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/**
 * Accepts only JPG, PNG and HEIC/HEIF. Both the extension and the MIME type must agree;
 * browsers other than Safari report HEIC with an empty MIME type, so that case falls back
 * to the extension. The server re-checks the real bytes.
 */
export function checkFile(file: Pick<File, 'name' | 'type' | 'size'>, maxBytes = DEFAULT_MAX_FILE_BYTES): FileCheck {
  const extMime = EXTENSION_TO_MIME[extensionOf(file.name)];
  if (!extMime) {
    return { ok: false, reason: 'Only PNG, JPG and HEIC files are allowed' };
  }
  const declared = file.type.toLowerCase();
  if (declared && declared !== 'application/octet-stream' && !ALLOWED_MIME.has(declared)) {
    return { ok: false, reason: 'Only PNG, JPG and HEIC files are allowed' };
  }
  if (file.size === 0) {
    return { ok: false, reason: 'File is empty' };
  }
  if (file.size > maxBytes) {
    return { ok: false, reason: `File is larger than ${Math.round(maxBytes / 1024 / 1024)}MB` };
  }
  return { ok: true, mimeType: ALLOWED_MIME.has(declared) ? declared : extMime };
}

export function isHeic(file: Pick<File, 'name' | 'type'>): boolean {
  return /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}
