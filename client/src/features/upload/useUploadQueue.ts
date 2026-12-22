import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { toast } from 'sonner';
import { api, uploadToStorage } from '../../api/client';
import type { PhotoSet } from '../../api/types';
import { checkFile, isHeic } from '../../lib/validation';
import { initialUploadState, uploadReducer, type LocalUpload } from './uploadReducer';

const UPLOAD_CONCURRENCY = 3;
const TERMINAL = new Set(['ACCEPTED', 'REJECTED', 'FAILED']);

async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let next = queue.shift(); next !== undefined; next = queue.shift()) await worker(next);
    }),
  );
}

interface Options {
  photoSetId: string | null;
  photoSet: PhotoSet | undefined;
  refresh: () => Promise<unknown>;
}

export function useUploadQueue({ photoSetId, photoSet, refresh }: Options) {
  const [state, dispatch] = useReducer(uploadReducer, initialUploadState);
  const itemsRef = useRef(state.items);
  itemsRef.current = state.items;

  const items = useMemo(() => state.order.map((id) => state.items[id]!), [state]);

  // Once the server has a verdict, the server record (with its thumbnail) replaces the local item.
  useEffect(() => {
    if (!photoSet) return;
    const done = new Set(photoSet.images.filter((i) => TERMINAL.has(i.status)).map((i) => i.id));
    const finished = items.filter((i) => i.imageId && done.has(i.imageId));
    if (finished.length === 0) return;
    finished.forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl));
    dispatch({ type: 'remove', localIds: finished.map((i) => i.localId) });
  }, [photoSet, items]);

  useEffect(
    () => () => {
      Object.values(itemsRef.current).forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl));
    },
    [],
  );

  const remainingSlots = useMemo(() => {
    if (!photoSet) return 0;
    const serverIds = new Set(photoSet.images.map((i) => i.id));
    const serverUsed = photoSet.counts.ACCEPTED + photoSet.counts.PROCESSING;
    const localUsed = items.filter(
      (i) => i.status !== 'error' && !(i.imageId && serverIds.has(i.imageId)),
    ).length;
    return Math.max(0, photoSet.limits.maxImages - serverUsed - localUsed);
  }, [photoSet, items]);

  const uploadOne = useCallback(
    async (item: LocalUpload, target: Parameters<typeof uploadToStorage>[0], imageId: string) => {
      try {
        dispatch({ type: 'status', localId: item.localId, status: 'uploading' });
        await uploadToStorage(target, item.file, (p) =>
          dispatch({ type: 'progress', localId: item.localId, progress: p }),
        );
        dispatch({ type: 'status', localId: item.localId, status: 'finalizing' });
        await api.completeUpload(imageId);
        dispatch({ type: 'status', localId: item.localId, status: 'processing' });
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed';
        dispatch({ type: 'status', localId: item.localId, status: 'error', error: message });
        // Free the slot reserved for this file on the server.
        api.deleteImage(imageId).catch(() => undefined);
        return false;
      }
    },
    [],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      if (!photoSetId || !photoSet || files.length === 0) return;

      const accepted: LocalUpload[] = [];
      for (const file of files) {
        const check = checkFile(file, photoSet.limits.maxBytes);
        if (!check.ok) {
          toast.error(`${file.name}: ${check.reason}`);
          continue;
        }
        accepted.push({
          localId: crypto.randomUUID(),
          file,
          name: file.name,
          mimeType: check.mimeType,
          previewUrl: isHeic(file) ? null : URL.createObjectURL(file),
          status: 'queued',
          progress: 0,
        });
      }
      if (accepted.length === 0) return;

      if (accepted.length > remainingSlots) {
        const dropped = accepted.splice(remainingSlots);
        dropped.forEach((i) => i.previewUrl && URL.revokeObjectURL(i.previewUrl));
        toast.warning(
          remainingSlots === 0
            ? `You can upload up to ${photoSet.limits.maxImages} photos. Delete one to add another.`
            : `Only ${remainingSlots} more photo${remainingSlots === 1 ? '' : 's'} can be added; ${dropped.length} skipped.`,
        );
        if (accepted.length === 0) return;
      }

      dispatch({ type: 'add', items: accepted });

      let presigned;
      try {
        presigned = await api.createUploads(
          photoSetId,
          accepted.map((i) => ({ filename: i.name, size: i.file.size, mimeType: i.mimeType })),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not start upload';
        toast.error(message);
        accepted.forEach((i) => dispatch({ type: 'status', localId: i.localId, status: 'error', error: message }));
        return;
      }

      const jobs = accepted.map((item, idx) => {
        const target = presigned.uploads[idx]!;
        dispatch({ type: 'assign', localId: item.localId, imageId: target.imageId });
        return { item, target };
      });

      let succeeded = 0;
      await runPool(jobs, UPLOAD_CONCURRENCY, async ({ item, target }) => {
        if (await uploadOne(item, target.upload, target.imageId)) {
          succeeded++;
          void refresh();
        }
      });

      if (succeeded > 0) {
        toast.success(
          succeeded === jobs.length
            ? 'Your photos have been successfully uploaded!'
            : `${succeeded} of ${jobs.length} photos uploaded. Retry the failed ones.`,
        );
      }
      void refresh();
    },
    [photoSetId, photoSet, remainingSlots, uploadOne, refresh],
  );

  const dismiss = useCallback((localId: string) => {
    const item = itemsRef.current[localId];
    if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
    dispatch({ type: 'remove', localIds: [localId] });
  }, []);

  const retry = useCallback(
    (localId: string) => {
      const item = itemsRef.current[localId];
      if (!item) return;
      dismiss(localId);
      void addFiles([item.file]);
    },
    [addFiles, dismiss],
  );

  const previewByImageId = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of items) if (i.imageId && i.previewUrl) map.set(i.imageId, i.previewUrl);
    return map;
  }, [items]);

  return {
    items,
    isUploading: items.some((i) => i.status === 'queued' || i.status === 'uploading' || i.status === 'finalizing'),
    remainingSlots,
    previewByImageId,
    addFiles,
    retry,
    dismiss,
  };
}
