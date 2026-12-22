import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { PhotoSet } from '../../api/types';

const STORAGE_KEY = 'aragon.photoSetId';
const POLL_MS = 1500;

let creating: Promise<string> | null = null;

/** Creates the set once even under StrictMode's double-invoked effects. */
function createPhotoSetOnce(): Promise<string> {
  creating ??= api
    .createPhotoSet()
    .then(({ id }) => {
      localStorage.setItem(STORAGE_KEY, id);
      return id;
    })
    .finally(() => {
      creating = null;
    });
  return creating;
}

export const photoSetQueryKey = (id: string | null) => ['photoSet', id] as const;

/**
 * The photo set stands in for the signed-in user's session; its id is kept in localStorage
 * so a refresh shows the same uploads.
 */
export function usePhotoSet(options: { forcePolling?: boolean } = {}) {
  const [photoSetId, setPhotoSetId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!photoSetId) void createPhotoSetOnce().then(setPhotoSetId);
  }, [photoSetId]);

  const query = useQuery<PhotoSet, Error>({
    queryKey: photoSetQueryKey(photoSetId),
    queryFn: () => api.getPhotoSet(photoSetId!),
    enabled: Boolean(photoSetId),
    refetchInterval: (q) =>
      options.forcePolling || q.state.data?.images.some((i) => i.status === 'PROCESSING') ? POLL_MS : false,
  });

  // The stored set no longer exists (e.g. database reset): start a fresh one.
  useEffect(() => {
    if (query.error instanceof ApiError && query.error.status === 404) {
      localStorage.removeItem(STORAGE_KEY);
      setPhotoSetId(null);
    }
  }, [query.error]);

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: photoSetQueryKey(photoSetId) }),
    [queryClient, photoSetId],
  );

  return { photoSetId, photoSet: query.data, isLoading: query.isLoading, refresh };
}
