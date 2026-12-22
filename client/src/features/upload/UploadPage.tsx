import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, ScanFace, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../api/client';
import type { PhotoSet, ServerImage } from '../../api/types';
import { CropModal } from './components/CropModal';
import { Dropzone } from './components/Dropzone';
import { Guidelines } from './components/Guidelines';
import { ProgressHeader } from './components/ProgressHeader';
import { AcceptedSection, ProcessingSection, RejectedSection } from './components/ResultSections';
import { UploadingFileList } from './components/UploadingFileList';
import { photoSetQueryKey, usePhotoSet } from './usePhotoSet';
import { useUploadQueue } from './useUploadQueue';

export function UploadPage() {
  const queryClient = useQueryClient();
  const { photoSetId, photoSet, isLoading, refresh } = usePhotoSet();
  const queue = useUploadQueue({ photoSetId, photoSet, refresh });
  const [cropping, setCropping] = useState<ServerImage | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (image: ServerImage) => api.deleteImage(image.id),
    onMutate: async (image) => {
      const key = photoSetQueryKey(photoSetId);
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<PhotoSet>(key, (prev) =>
        prev
          ? {
              ...prev,
              images: prev.images.filter((i) => i.id !== image.id),
              counts: { ...prev.counts, [image.status]: Math.max(0, prev.counts[image.status] - 1) },
            }
          : prev,
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not delete photo'),
    onSettled: () => refresh(),
  });

  const groups = useMemo(() => {
    const images = photoSet?.images ?? [];
    return {
      processing: images.filter((i) => i.status === 'PROCESSING'),
      accepted: images.filter((i) => i.status === 'ACCEPTED'),
      rejected: images.filter((i) => i.status === 'REJECTED' || i.status === 'FAILED'),
    };
  }, [photoSet]);

  const deletingIds = new Set(
    deleteMutation.isPending && deleteMutation.variables ? [deleteMutation.variables.id] : [],
  );
  const limits = photoSet?.limits ?? { maxImages: 10, minAccepted: 6, maxBytes: 0 };
  const acceptedCount = groups.accepted.length;
  const hasAnything = queue.items.length > 0 || (photoSet?.images.length ?? 0) > 0;

  const handleCropped = async (file: File) => {
    if (!cropping) return;
    await api.deleteImage(cropping.id);
    setCropping(null);
    await refresh();
    void queue.addFiles([file]);
  };

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-6">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-orange-400 to-red-500 text-white">
              <ScanFace className="size-5" />
            </span>
            <span className="text-lg font-bold">Aragon.ai</span>
          </div>
          <div className="mx-auto h-2.5 w-full max-w-md overflow-hidden rounded-full bg-slate-200">
            <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-red-500 via-orange-500 to-amber-400" />
          </div>
          <button type="button" className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-6 py-8 md:grid-cols-[300px_1fr]">
        <aside className="md:sticky md:top-24 md:self-start">
          <ScanFace className="mb-2 size-6 text-brand-500" />
          <h1 className="text-2xl font-bold">Upload photos</h1>
          <p className="mt-2 mb-6 text-sm text-slate-500">
            Now the fun begins! Select at least{' '}
            <strong className="text-slate-700">{limits.minAccepted} of your best photos.</strong> Uploading{' '}
            <strong className="text-slate-700">a mix of close-ups, selfies and mid-range shots</strong> can help the
            AI better capture your face and body type.
          </p>

          <Dropzone
            onFiles={(files) => void queue.addFiles(files)}
            isUploading={queue.isUploading}
            isReady={Boolean(photoSet)}
            limitReached={queue.remainingSlots === 0}
          />
          <UploadingFileList items={queue.items} onRetry={queue.retry} onDismiss={queue.dismiss} />
        </aside>

        <section className="min-w-0 space-y-5">
          <ProgressHeader accepted={acceptedCount} max={limits.maxImages} min={limits.minAccepted} />

          {isLoading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="size-6 animate-spin text-slate-400" />
            </div>
          ) : (
            <>
              <ProcessingSection
                local={queue.items}
                server={groups.processing}
                previewByImageId={queue.previewByImageId}
              />
              <AcceptedSection images={groups.accepted} deletingIds={deletingIds} onDelete={deleteMutation.mutate} />
              <RejectedSection
                images={groups.rejected}
                acceptedCount={acceptedCount}
                minAccepted={limits.minAccepted}
                deletingIds={deletingIds}
                onDelete={deleteMutation.mutate}
                onCrop={setCropping}
              />
              <Guidelines defaultOpen={!hasAnything} />
            </>
          )}
        </section>
      </main>

      {cropping?.imageUrl && (
        <CropModal
          src={cropping.imageUrl}
          filename={cropping.filename}
          onCancel={() => setCropping(null)}
          onCropped={handleCropped}
        />
      )}
    </div>
  );
}
