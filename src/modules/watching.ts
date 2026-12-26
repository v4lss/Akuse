import Store from 'electron-store';

import type { ListAnimeData } from '../types/anilistAPITypes';
import type { Media, MediaListStatus } from '../types/anilistGraphQLTypes';
import type { EpisodeHistoryEntry, HistoryEntries } from '../types/historyTypes';
import { isAkuseAccount, listEntry } from './akuseAccount';
import {
  getAnimesByIds,
  getViewerLists,
  updateAnimeFromList,
} from './anilist/anilistApi';
import { getAnimeHistory, getHistoryEntries } from './history';
import { t } from './i18n';
import { getAvailableEpisodes, getVideoId, isSingle } from './utils';

const STORE = new Store();

/** What the viewer is watching: which episode comes next and how much is left. */

/** from here on only the ending is left: the player counts it as watched too */
export const WATCHED = 0.85;

type Episodes = Record<number, EpisodeHistoryEntry>;

export const isWatched = (entry?: EpisodeHistoryEntry) =>
  !!entry?.duration && entry.time / entry.duration >= WATCHED;

/** second where an episode starts: where it was left, if there was more than the ending */
export const resumeAt = (entry?: EpisodeHistoryEntry) =>
  entry && !isWatched(entry) ? entry.time : 0;

/**
 * How the viewer's list changes with an episode, watched or left halfway.
 * null: it stays as it is. The progress never goes back.
 */
export const listAfterEpisode = (
  media: Media,
  entry: { status: MediaListStatus; progress: number } | null,
  episode: number,
  completed: boolean,
): { status: MediaListStatus; progress: number } | null => {
  const seen = completed ? episode : episode - 1;
  const progress = entry?.progress ?? 0;
  const all = !!media.episodes && seen >= media.episodes;

  switch (entry?.status) {
    // watching it again: the count starts over
    case 'COMPLETED':
      return completed && !all ? { status: 'REPEATING', progress: seen } : null;
    case 'REPEATING':
      return completed && seen > progress
        ? { status: all ? 'COMPLETED' : 'REPEATING', progress: seen }
        : null;
    case 'CURRENT':
    case 'PAUSED':
      if (seen <= progress) return null;
    // falls through
    default:
      return {
        status: all ? 'COMPLETED' : 'CURRENT',
        progress: Math.max(seen, progress),
      };
  }
};

/** the same, in the account's list: unless the viewer turned it off */
export const updateListAfter = (
  media: Media,
  episode: number,
  completed: boolean,
) => {
  if (!isAkuseAccount() || STORE.get('update_progress') === false) return;
  const next = listAfterEpisode(
    media,
    listEntry(media.id!),
    episode,
    completed,
  );
  if (next)
    updateAnimeFromList(media.id, next.status, undefined, next.progress);
};

/** episodes watched: what the list says or what was watched here, whichever is ahead */
export const watchedEpisodes = (mediaId: number) => {
  const inList = listEntry(mediaId);
  // watching it again: the history still has the first time
  if (inList?.status === 'REPEATING') return inList.progress;
  return Math.max(
    inList?.progress ?? 0,
    ...Object.entries(getAnimeHistory(mediaId)?.history ?? {})
      .filter(([, entry]) => isWatched(entry))
      .map(([episode]) => Number(episode)),
  );
};

/** in the viewer's library: in the list, or watched on this device */
export const inLibrary = (mediaId: number) =>
  !!listEntry(mediaId) || !!getAnimeHistory(mediaId);

export interface NextEpisode {
  episode: number;
  /** seconds of it already watched */
  time: number;
  duration?: number;
  aired: boolean;
}

/** the episode left halfway, or the one after the last watched; null: nothing left */
export const nextEpisode = (
  media: Media,
  history: Episodes = {},
  progress = media.mediaListEntry?.progress ?? 0,
): NextEpisode | null => {
  const [last] = Object.entries(history)
    .map(([episode, entry]) => ({ episode: Number(episode), ...entry }))
    .sort((a, b) => b.timestamp - a.timestamp);

  const halfway =
    last && !isWatched(last)
      ? { episode: last.episode, time: last.time, duration: last.duration, aired: true }
      : null;
  if (halfway && halfway.episode > progress) return halfway;

  const next = Math.max(progress, last && !halfway ? last.episode : 0) + 1;
  // all watched: only what was opened again is left
  if (media.episodes && next > media.episodes) return halfway;

  const started = history[next];
  return {
    episode: next,
    time: started && !isWatched(started) ? started.time : 0,
    duration: started?.duration,
    aired: next <= (getAvailableEpisodes(media) ?? Infinity),
  };
};

export interface Watching {
  anime: ListAnimeData;
  next: NextEpisode;
}

const CLOSED = ['COMPLETED', 'DROPPED'];

/** the anime to go on with, last watched first; those waiting for an episode at the end */
export const continueWatching = (
  anime: ListAnimeData[],
  history: HistoryEntries,
): Watching[] =>
  anime
    .filter(({ media }) => !CLOSED.includes(media.mediaListEntry?.status ?? ''))
    .map((entry) => {
      const episodes = history[entry.media.id!]?.history ?? {};
      return {
        anime: entry,
        next: nextEpisode(entry.media, episodes, watchedEpisodes(entry.media.id!)),
        at: Math.max(
          entry.updatedAt ?? 0,
          ...Object.values(episodes).map(({ timestamp }) => timestamp),
        ),
      };
    })
    .filter((entry): entry is typeof entry & Watching => !!entry.next)
    .sort((a, b) => Number(b.next.aired) - Number(a.next.aired) || b.at - a.at);

/** the anime watched on this device, last watched first */
export const historyAnime = async (): Promise<ListAnimeData[]> => {
  const lastWatched = ({ history }: { history: Episodes }) =>
    Math.max(0, ...Object.values(history).map(({ timestamp }) => timestamp));
  const saved = Object.values(getHistoryEntries())
    .sort((a, b) => lastWatched(b) - lastWatched(a))
    .map(({ data }) => data);
  // what was saved when it was watched may be old: new episodes, dates
  const today = await getAnimesByIds(saved.map(({ media }) => media.id!)).catch(
    () => new Map<number, Media>(),
  );
  return saved.map((entry) => ({
    ...entry,
    media: today.get(entry.media.id!) ?? entry.media,
  }));
};

const listOrHistory = async (...statuses: MediaListStatus[]) => {
  const list = isAkuseAccount() ? await getViewerLists(1, ...statuses) : [];
  return list.length ? list : historyAnime();
};

/** the anime being watched: the account's list, or this device's history */
export const loadWatching = async (): Promise<Watching[]> =>
  continueWatching(await listOrHistory('CURRENT', 'REPEATING'), getHistoryEntries());

/** every anime of the viewer, last changed first */
export const loadLibrary = () =>
  listOrHistory('CURRENT', 'PLANNING', 'COMPLETED', 'PAUSED', 'DROPPED', 'REPEATING');

/** how far the viewer is: "Vas por el 6 de 12"; undefined: not watching it, or only one */
export const progressLabel = (media: Media) => {
  const id = media.id!;
  const watched = watchedEpisodes(id);
  const next = nextEpisode(media, getAnimeHistory(id)?.history, watched);
  if (
    !next ||
    isSingle(media) ||
    media.episodes === 1 ||
    ['PLANNING', ...CLOSED].includes(listEntry(id)?.status ?? '')
  )
    return undefined;
  if (!next.aired) return watched ? t('Up to date') : undefined;
  const total = media.episodes ?? getAvailableEpisodes(media);
  return total
    ? t('Up to episode {n} of {total}', { n: next.episode, total })
    : t('Up to episode {n}', { n: next.episode });
};

/** what the main button of an anime says */
export const watchLabel = (media: Media, next: NextEpisode | null) => {
  if (media.format === 'MOVIE')
    return t(!next ? 'Watch the movie again' : next.time ? 'Continue the movie' : 'Watch the movie');
  if (media.format === 'MUSIC') {
    if (!getVideoId(media)) return t('Search on YouTube');
    return t(next ? 'Watch the video' : 'Watch the video again');
  }
  if (!next) return t('Watch again from episode 1');
  return t(next.time ? 'Continue episode {n}' : 'Watch episode {n}', { n: next.episode });
};
