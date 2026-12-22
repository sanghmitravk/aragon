import { describe, expect, it } from 'vitest';
import { checkFile, isHeic } from './validation';

const file = (name: string, type: string, size = 1_000_000) => ({ name, type, size });

describe('checkFile', () => {
  it.each([
    ['photo.jpg', 'image/jpeg', 'image/jpeg'],
    ['photo.JPEG', 'image/jpeg', 'image/jpeg'],
    ['photo.png', 'image/png', 'image/png'],
    ['IMG_0001.HEIC', 'image/heic', 'image/heic'],
    ['IMG_0001.heic', '', 'image/heic'],
    ['IMG_0001.heif', 'application/octet-stream', 'image/heif'],
  ])('accepts %s (%s)', (name, type, expected) => {
    expect(checkFile(file(name, type))).toEqual({ ok: true, mimeType: expected });
  });

  it.each([
    ['animation.gif', 'image/gif'],
    ['photo.webp', 'image/webp'],
    ['document.pdf', 'application/pdf'],
    ['no-extension', 'image/jpeg'],
    ['photo.jpg', 'image/gif'],
    ['malware.jpg', 'application/x-msdownload'],
  ])('rejects %s (%s)', (name, type) => {
    expect(checkFile(file(name, type)).ok).toBe(false);
  });

  it('rejects empty and oversize files', () => {
    expect(checkFile(file('a.jpg', 'image/jpeg', 0))).toMatchObject({ ok: false, reason: 'File is empty' });
    expect(checkFile(file('a.jpg', 'image/jpeg', 200 * 1024 * 1024))).toMatchObject({ ok: false });
    expect(checkFile(file('a.jpg', 'image/jpeg', 5_000), 4_000)).toMatchObject({ ok: false });
  });
});

describe('isHeic', () => {
  it('detects HEIC by MIME type or extension', () => {
    expect(isHeic({ name: 'a.HEIC', type: '' })).toBe(true);
    expect(isHeic({ name: 'a.bin', type: 'image/heif' })).toBe(true);
    expect(isHeic({ name: 'a.jpg', type: 'image/jpeg' })).toBe(false);
  });
});
