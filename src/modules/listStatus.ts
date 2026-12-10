import type { MediaListStatus } from '../types/anilistGraphQLTypes';

/**
 * List changes made in this session (add / remove / completed...).
 * Anime cards keep the data they were loaded with, so the anime page
 * reads the status from here first, and the Library reloads on change.
 */

interface ListEntry {
  status?: MediaListStatus;
  id?: number;
}

const entries = new Map<number, ListEntry>();
const listeners = new Set<() => void>();

export const getListEntry = (mediaId: number): ListEntry | undefined =>
  entries.get(mediaId);

export const setListEntry = (mediaId: number, entry: ListEntry) => {
  entries.set(mediaId, entry);
  listeners.forEach((listener) => listener());
};

export const onListChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
