import clsx from 'clsx';
import { ImageIcon, Loader2, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';

interface Props {
  src: string | null;
  alt: string;
  processing?: boolean;
  onDelete?: () => void;
  deleting?: boolean;
  overlay?: ReactNode;
  caption?: ReactNode;
}

export function ImageCard({ src, alt, processing, onDelete, deleting, overlay, caption }: Props) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-slate-100 shadow-sm">
        {src && !failed ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            onError={() => setFailed(true)}
            className={clsx('size-full object-cover', processing && 'scale-105 blur-[3px] brightness-90')}
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-1 text-slate-400">
            <ImageIcon className="size-8" />
            <span className="max-w-full truncate px-2 text-[10px]">{alt}</span>
          </div>
        )}
        {processing && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/20">
            <Loader2 className="size-7 animate-spin text-white drop-shadow" />
          </div>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            className="absolute top-2 right-2 rounded-full bg-white/90 p-1.5 text-slate-600 shadow hover:bg-white hover:text-red-600 disabled:opacity-60"
            aria-label={`Delete ${alt}`}
          >
            {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
          </button>
        )}
        {overlay}
      </div>
      {caption && <figcaption className="text-center">{caption}</figcaption>}
    </figure>
  );
}
