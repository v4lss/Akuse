import { History, AnimeHistoryEntry, EpisodeHistoryEntry, HistoryEntries } from "../types/historyTypes";
import Store from "electron-store";

const store = new Store();
var history = (store.get('history') || { entries: {} }) as History;

const listeners = new Set<() => void>();

/** calls back when something is watched, or the history is cleared */
export const onHistoryChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Get the history entry for the anime's id.
 *
 * @param animeId
 * @returns anime history
 */
export const getAnimeHistory = (
  animeId: number
): AnimeHistoryEntry | undefined => history.entries[animeId];

/**
 * Get all entries from local history.
 *
 * @returns history entries
 */
export const getHistoryEntries = (): HistoryEntries => history.entries;

/**
 * Get local history.
 *
 * @returns local history.
 */
export const getHistory = (): History => history;

/**
 * Get history entry for a specific episode
 *
 * @param animeId
 * @param episodeNumber
 * @returns history entry
 */
export const getEpisodeHistory = (
  animeId: number,
  episodeNumber: number
): EpisodeHistoryEntry | undefined => getAnimeHistory(animeId)?.history[episodeNumber]


/**
 * Set local history.
 *
 * @param newHistory
 */
export const setHistory = (
  newHistory: History
) => {
  history = newHistory;
  store.set('history', newHistory);
  listeners.forEach((listener) => listener());
}

/**
 * Update the anime's entry
 *
 * @param animeHistory
 * @param notify false: nothing on screen has to change yet (the player saves
 *   the time every so often)
 */
export const setAnimeHistory = (
  animeHistory: AnimeHistoryEntry,
  notify = true
) => {
  const listAnimeData = animeHistory.data;
  const animeId = (listAnimeData.media.id || listAnimeData.media.mediaListEntry && listAnimeData.media.mediaListEntry.id) as number

  // the related and recommended anime are most of the data, and the whole
  // history is written on every change: only the anime itself is kept
  const { relations, recommendations, ...media } = listAnimeData.media;
  history.entries[animeId] = { ...animeHistory, data: { ...listAnimeData, media } };

  store.set('history', history);
  if (notify) listeners.forEach((listener) => listener());
}
