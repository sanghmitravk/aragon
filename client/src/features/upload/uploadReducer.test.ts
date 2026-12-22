import { describe, expect, it } from 'vitest';
import { initialUploadState, uploadReducer, type LocalUpload } from './uploadReducer';

const item = (localId: string): LocalUpload => ({
  localId,
  file: new File(['x'], `${localId}.jpg`, { type: 'image/jpeg' }),
  name: `${localId}.jpg`,
  mimeType: 'image/jpeg',
  previewUrl: null,
  status: 'queued',
  progress: 0,
});

describe('uploadReducer', () => {
  it('tracks a file from queued to processing', () => {
    let s = uploadReducer(initialUploadState, { type: 'add', items: [item('a'), item('b')] });
    expect(s.order).toEqual(['a', 'b']);

    s = uploadReducer(s, { type: 'assign', localId: 'a', imageId: 'img-1' });
    s = uploadReducer(s, { type: 'status', localId: 'a', status: 'uploading' });
    s = uploadReducer(s, { type: 'progress', localId: 'a', progress: 0.4 });
    expect(s.items.a).toMatchObject({ imageId: 'img-1', status: 'uploading', progress: 0.4 });

    s = uploadReducer(s, { type: 'status', localId: 'a', status: 'processing' });
    expect(s.items.a).toMatchObject({ status: 'processing', progress: 1 });
    expect(s.items.b!.status).toBe('queued');
  });

  it('records errors and removes items', () => {
    let s = uploadReducer(initialUploadState, { type: 'add', items: [item('a'), item('b')] });
    s = uploadReducer(s, { type: 'status', localId: 'b', status: 'error', error: 'Network error' });
    expect(s.items.b).toMatchObject({ status: 'error', error: 'Network error' });

    s = uploadReducer(s, { type: 'remove', localIds: ['a'] });
    expect(s.order).toEqual(['b']);
    expect(s.items.a).toBeUndefined();
  });

  it('ignores updates for unknown items', () => {
    const s = uploadReducer(initialUploadState, { type: 'progress', localId: 'ghost', progress: 1 });
    expect(s).toBe(initialUploadState);
  });
});
