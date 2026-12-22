import { Loader2, X } from 'lucide-react';
import { useCallback, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';

const MIN_SIDE_PX = 512;

interface Props {
  src: string;
  filename: string;
  onCancel: () => void;
  onCropped: (file: File) => Promise<void> | void;
}

async function cropToFile(src: string, area: Area, filename: string): Promise<File> {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = src;
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(area.width);
  canvas.height = Math.round(area.height);
  canvas.getContext('2d')!.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Crop failed'))), 'image/jpeg', 0.95),
  );
  const base = filename.replace(/\.[^.]+$/, '');
  return new File([blob], `${base}-cropped.jpg`, { type: 'image/jpeg' });
}

/** Lets the user zoom in on a "face too far away" photo and re-upload the crop. */
export function CropModal({ src, filename, onCancel, onCropped }: Props) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1.8);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onCropComplete = useCallback((_: Area, pixels: Area) => setArea(pixels), []);

  const save = async () => {
    if (!area) return;
    setBusy(true);
    setError(null);
    try {
      await onCropped(await cropToFile(src, area, filename));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not crop this photo');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="font-semibold">Crop photo</h2>
          <button type="button" onClick={onCancel} aria-label="Close" className="rounded p-1 hover:bg-slate-100">
            <X className="size-4" />
          </button>
        </div>
        <div className="relative h-96 bg-slate-900">
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            maxZoom={5}
            aspect={3 / 4}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={onCropComplete}
            mediaProps={{ crossOrigin: 'anonymous' }}
          />
        </div>
        <div className="space-y-3 px-5 py-4">
          <label className="flex items-center gap-3 text-sm text-slate-600">
            Zoom
            <input
              type="range"
              min={1}
              max={5}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-orange-500"
            />
          </label>
          <p className="text-xs text-slate-500">Zoom in so your face fills more of the frame, then upload the crop.</p>
          {area && (
            <p className={`text-xs ${Math.min(area.width, area.height) < MIN_SIDE_PX ? 'text-amber-600' : 'text-slate-400'}`}>
              Crop size {Math.round(area.width)} × {Math.round(area.height)}px
              {Math.min(area.width, area.height) < MIN_SIDE_PX &&
                ` — below ${MIN_SIDE_PX}px, this will be rejected as low resolution. Zoom out a little.`}
            </p>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-slate-700 hover:bg-slate-100">
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={busy || !area}
              className="inline-flex items-center gap-2 rounded-md bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
            >
              {busy && <Loader2 className="size-4 animate-spin" />} Upload cropped photo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
