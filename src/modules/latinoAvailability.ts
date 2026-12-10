import Store from 'electron-store';

import type { ListAnimeData } from '../types/anilistAPITypes';
import {
  getSourceFromProvider,
  searchAutomaticMatchInProvider,
} from './providers/api';
import { getProviderSearchMatch, setProviderSearchMatch } from './storeVariables';

/**
 * Checks whether an anime can be watched with a given source
 * (by finding it and resolving its first episode). The match found
 * is remembered, so pressing "Watch" afterwards starts right away.
 */

const STORE = new Store();
const LATINO = 'LATINO';
const CHECK_TIMEOUT = 20000;
const cache = new Map<string, Promise<boolean>>();

const withTimeout = <T,>(promise: Promise<T>, fallback: T) =>
  Promise.race([
    promise,
    new Promise<T>((resolve) =>
      setTimeout(() => resolve(fallback), CHECK_TIMEOUT),
    ),
  ]);

const check = async (
  listAnimeData: ListAnimeData,
  provider: string,
): Promise<boolean> => {
  const anilistId = listAnimeData.media.id!;
  const dubbed = STORE.get('dubbed') as boolean;

  try {
    let match = getProviderSearchMatch(anilistId, provider as any, dubbed);

    if (!match) {
      // the source is passed explicitly: checks never touch the active one
      match = await searchAutomaticMatchInProvider(listAnimeData, 1, provider);
      if (!match) return false;
      setProviderSearchMatch(anilistId, provider as any, dubbed, match);
    }

    const source = await getSourceFromProvider(match.id, 1, provider);
    return !!source;
  } catch (error) {
    console.log(error);
    return false;
  }
};

export const isLatinoSelected = () => STORE.get('source_flag') === LATINO;

/** whether the anime can be played with `provider`; once per session */
export const checkAvailability = (
  listAnimeData: ListAnimeData,
  provider: string,
): Promise<boolean> => {
  const id = listAnimeData.media.id;
  if (!id) return Promise.resolve(true);

  const key = `${id}-${provider}`;
  if (!cache.has(key))
    cache.set(key, withTimeout(check(listAnimeData, provider), false));
  return cache.get(key)!;
};

export const checkLatinoAvailability = (listAnimeData: ListAnimeData) =>
  checkAvailability(listAnimeData, LATINO);

/** first source of `candidates` that has the anime, or null */
export const findAvailableSource = async (
  listAnimeData: ListAnimeData,
  candidates: string[],
): Promise<string | null> => {
  for (const provider of candidates) {
    if (await checkAvailability(listAnimeData, provider)) return provider;
  }
  return null;
};
