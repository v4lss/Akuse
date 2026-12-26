import Store from 'electron-store';

import type { AnimeHistoryEntry, HistoryEntries } from '../types/historyTypes';
import { getHistoryEntries, setHistory } from './history';

/** The history and settings of this device in a file, to keep it or move to another one. */

const STORE = new Store();

/** what is saved besides the history, never the session of the account */
const SETTINGS: Record<string, string> = {
  source_flag: 'string',
  series_audio: 'object',
  autoplay_next: 'boolean',
  auto_skip: 'boolean',
  intro_skip_time: 'number',
  key_press_skip: 'number',
  hide_unseen: 'boolean',
  disabled_sites: 'array',
  tint: 'string',
  covers: 'string',
  less_motion: 'boolean',
  language: 'string',
  adult_content: 'boolean',
  update_progress: 'boolean',
  discord: 'boolean',
  favourites: 'array',
};

const typeOf = (value: unknown) => {
  if (Array.isArray(value)) return 'array';
  return value === null ? 'null' : typeof value;
};

export const createBackup = () =>
  JSON.stringify({
    app: 'akuse',
    history: getHistoryEntries(),
    settings: Object.fromEntries(
      Object.keys(SETTINGS)
        .filter((key) => STORE.has(key))
        .map((key) => [key, STORE.get(key)]),
    ),
  });

/** leaves out what is not an anime with the times of its episodes */
const readHistory = (entries: Record<string, any>): HistoryEntries =>
  Object.fromEntries(
    Object.values(entries)
      .filter(
        (entry) => typeof entry?.data?.media?.id === 'number' && typeOf(entry.history) === 'object',
      )
      .map(({ data, history }): [number, AnimeHistoryEntry] => [
        data.media.id,
        {
          data,
          history: Object.fromEntries(
            Object.entries<any>(history).filter(
              ([episode, at]) =>
                Number(episode) > 0 && [at?.time, at?.timestamp].every(Number.isFinite),
            ),
          ),
        },
      ]),
  );

/** both histories; an episode in the two is where it was left last */
const merge = (here: HistoryEntries, saved: HistoryEntries): HistoryEntries => {
  const merged = { ...here };
  for (const [key, { data, history }] of Object.entries(saved)) {
    const id = Number(key);
    const episodes = { ...history };
    for (const [episode, entry] of Object.entries(here[id]?.history ?? {}))
      if (!(episodes[Number(episode)]?.timestamp > entry.timestamp))
        episodes[Number(episode)] = entry;
    merged[id] = { data: here[id]?.data ?? data, history: episodes };
  }
  return merged;
};

/** @returns how many anime it had in its history; null: the file is not a backup */
export const restoreBackup = (text: string): number | null => {
  let backup: any;
  try {
    backup = JSON.parse(text);
  } catch {
    return null;
  }
  if (backup?.app !== 'akuse' || typeOf(backup.history) !== 'object') return null;

  const saved = readHistory(backup.history);
  setHistory({ entries: merge(getHistoryEntries(), saved) });
  for (const [key, type] of Object.entries(SETTINGS)) {
    const value = backup.settings?.[key];
    if (typeOf(value) === type) STORE.set(key, value);
  }
  return Object.keys(saved).length;
};
