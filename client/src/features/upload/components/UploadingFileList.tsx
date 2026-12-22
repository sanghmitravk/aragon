import { AlertCircle, CheckCircle2, ImageIcon, Loader2, RotateCcw, X } from 'lucide-react';
import type { LocalUpload } from '../uploadReducer';

interface Props {
  items: LocalUpload[];
  onRetry: (localId: string) => void;
  onDismiss: (localId: string) => void;
}

export function UploadingFileList({ items, onRetry, onDismiss }: Props) {
  const visible = items.filter((i) => i.status !== 'processing');
  if (visible.length === 0) return null;

  return (
    <div className="mt-4">
      <p className="mb-2 text-xs text-slate-500">It can take up to 1 minute to upload</p>
      <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {visible.map((item) => (
          <li key={item.localId} className="flex items-center gap-3 px-3 py-2">
            <ImageIcon className="size-4 shrink-0 text-slate-400" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-slate-700" title={item.name}>
                {item.name}
              </p>
              {item.status === 'uploading' && (
                <div className="mt-1 h-1 overflow-hidden rounded bg-slate-100">
                  <div
                    className="h-full bg-brand-500 transition-[width]"
                    style={{ width: `${Math.round(item.progress * 100)}%` }}
                  />
                </div>
              )}
              {item.status === 'error' && <p className="text-xs text-red-600">{item.error}</p>}
            </div>
            {item.status === 'error' ? (
              <div className="flex items-center gap-1">
                <AlertCircle className="size-4 text-red-500" />
                <button
                  type="button"
                  onClick={() => onRetry(item.localId)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100"
                  aria-label={`Retry ${item.name}`}
                >
                  <RotateCcw className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDismiss(item.localId)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100"
                  aria-label={`Remove ${item.name}`}
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : item.status === 'finalizing' ? (
              <CheckCircle2 className="size-4 text-green-500" />
            ) : (
              <Loader2 className="size-4 animate-spin text-brand-500" />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
