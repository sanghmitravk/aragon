import clsx from 'clsx';
import { Loader2, Upload } from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { ACCEPT_ATTRIBUTE } from '../../../lib/validation';

interface Props {
  onFiles: (files: File[]) => void;
  isUploading: boolean;
  isReady: boolean;
  limitReached: boolean;
}

export function Dropzone({ onFiles, isUploading, isReady, limitReached }: Props) {
  const disabled = !isReady || limitReached;
  // Validation is done by checkFile so HEIC files with an empty MIME type aren't silently dropped
  // and every rejected file gets a specific message.
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: onFiles,
    multiple: true,
    disabled: disabled || isUploading,
    noClick: false,
  });

  return (
    <div
      {...getRootProps()}
      className={clsx(
        'flex cursor-pointer flex-col items-center gap-3 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors',
        isDragActive ? 'border-brand-500 bg-brand-50' : 'border-slate-300 hover:border-brand-400',
        (disabled || isUploading) && 'cursor-not-allowed opacity-80',
      )}
      aria-label="Upload photos"
    >
      <input {...getInputProps({ accept: ACCEPT_ATTRIBUTE })} data-testid="file-input" />
      <button
        type="button"
        disabled={disabled || isUploading}
        className={clsx(
          'inline-flex cursor-pointer items-center gap-2 rounded-md px-5 py-2 text-sm font-semibold text-white shadow-sm hover:cursor-pointer',
          isUploading ? 'bg-brand-400' : 'bg-brand-500 hover:bg-brand-600',
          'disabled:cursor-not-allowed',
        )}
      >
        {isUploading ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Uploading...
          </>
        ) : (
          <>
            <Upload className="size-4" /> Upload files
          </>
        )}
      </button>
      <div>
        <p className="text-sm font-semibold text-slate-800">Click to upload or drag and drop</p>
        <p className="text-xs text-slate-500">PNG, JPG, HEIC up to 120MB</p>
      </div>
      {isReady && limitReached && !isUploading && (
        <p className="text-xs font-medium text-amber-600">Photo limit reached. Delete a photo to add another.</p>
      )}
    </div>
  );
}
