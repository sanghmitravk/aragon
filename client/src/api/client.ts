import type { PhotoSet, PresignedUpload, ServerImage } from './types';

const BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'UNKNOWN',
      body?.error?.message ?? `Request failed (${res.status})`,
    );
  }
  return body as T;
}

export const api = {
  createPhotoSet: () => request<{ id: string }>('/photo-sets', { method: 'POST' }),
  getPhotoSet: (id: string) => request<PhotoSet>(`/photo-sets/${id}`),
  createUploads: (photoSetId: string, files: { filename: string; size: number; mimeType: string }[]) =>
    request<{ uploads: PresignedUpload[] }>(`/photo-sets/${photoSetId}/images`, {
      method: 'POST',
      body: JSON.stringify({ files }),
    }),
  completeUpload: (imageId: string) =>
    request<ServerImage>(`/images/${imageId}/complete`, { method: 'POST' }),
  deleteImage: (imageId: string) => request<void>(`/images/${imageId}`, { method: 'DELETE' }),
};

/** Uploads straight to S3 with a presigned POST, reporting progress (fetch can't). */
export function uploadToStorage(
  target: PresignedUpload['upload'],
  file: Blob,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(target.fields)) form.append(k, v);
    form.append('file', file); // must be the last field

    const xhr = new XMLHttpRequest();
    xhr.open('POST', target.url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Storage upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error('Network error while uploading'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(form);
  });
}
