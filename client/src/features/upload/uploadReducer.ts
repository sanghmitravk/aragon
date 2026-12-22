export type LocalStatus = 'queued' | 'uploading' | 'finalizing' | 'processing' | 'error';

export interface LocalUpload {
  localId: string;
  file: File;
  name: string;
  mimeType: string;
  /** Object URL for an instant preview; null for HEIC, which most browsers can't render. */
  previewUrl: string | null;
  status: LocalStatus;
  progress: number;
  imageId?: string;
  error?: string;
}

export interface UploadState {
  order: string[];
  items: Record<string, LocalUpload>;
}

export type UploadAction =
  | { type: 'add'; items: LocalUpload[] }
  | { type: 'assign'; localId: string; imageId: string }
  | { type: 'progress'; localId: string; progress: number }
  | { type: 'status'; localId: string; status: LocalStatus; error?: string }
  | { type: 'remove'; localIds: string[] };

export const initialUploadState: UploadState = { order: [], items: {} };

function patch(state: UploadState, localId: string, changes: Partial<LocalUpload>): UploadState {
  const item = state.items[localId];
  if (!item) return state;
  return { ...state, items: { ...state.items, [localId]: { ...item, ...changes } } };
}

export function uploadReducer(state: UploadState, action: UploadAction): UploadState {
  switch (action.type) {
    case 'add': {
      const items = { ...state.items };
      for (const item of action.items) items[item.localId] = item;
      return { order: [...state.order, ...action.items.map((i) => i.localId)], items };
    }
    case 'assign':
      return patch(state, action.localId, { imageId: action.imageId });
    case 'progress':
      return patch(state, action.localId, { progress: action.progress });
    case 'status':
      return patch(state, action.localId, {
        status: action.status,
        error: action.error,
        ...(action.status === 'processing' ? { progress: 1 } : {}),
      });
    case 'remove': {
      const drop = new Set(action.localIds);
      const items = { ...state.items };
      for (const id of drop) delete items[id];
      return { order: state.order.filter((id) => !drop.has(id)), items };
    }
  }
}
