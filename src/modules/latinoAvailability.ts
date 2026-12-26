import Store from 'electron-store';

import type { ListAnimeData } from '../types/anilistAPITypes';
import type { Media } from '../types/anilistGraphQLTypes';
import { isLatino, setLatinoConfirmed } from './latinoCatalog';
import {
  getSourceFromProvider,
  latinoHentai,
  searchAutomaticMatchInProvider,
} from './providers/api';
import { isOn } from './providers/combined';
import { getProviderSearchMatch, setProviderSearchMatch } from './storeVariables';

/**
 * Checks whether an anime can be watched with a given source
 * (by finding it and resolving its first episode). The match found
 * is remembered, so pressing "Watch" afterwards starts right away.
 */

const STORE = new Store();
const LATINO = 'LATINO';
// a slow site can take 20 s only to find the anime (see combined.ts)
const CHECK_TIMEOUT = 30000;
const cache = new Map<string, Promise<boolean>>();

const withTimeout = <T,>(promise: Promise<T>, fallback: T) =>
  Promise.race([
    promise,
    new Promise<T>((resolve) =>
      setTimeout(() => resolve(fallback), CHECK_TIMEOUT),
    ),
  ]);

/** remembered match of the anime in `provider`, or a new automatic search */
export const findMatch = async (
  listAnimeData: ListAnimeData,
  provider: string,
): Promise<any | null> => {
  const anilistId = listAnimeData.media.id!;
  const dubbed = STORE.get('dubbed') as boolean;
  let match = getProviderSearchMatch(anilistId, provider as any, dubbed);
  if (!match) {
    // the source is passed explicitly: searches never touch the active one
    match = await searchAutomaticMatchInProvider(listAnimeData, provider);
    if (match) setProviderSearchMatch(anilistId, provider as any, dubbed, match);
  }
  return match ?? null;
};

const check = async (
  listAnimeData: ListAnimeData,
  provider: string,
): Promise<boolean> => {
  try {
    const match = await findMatch(listAnimeData, provider);
    return !!match && !!(await getSourceFromProvider(match.id, 1, provider, true));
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

  const key = `${id}-${provider}-${STORE.get('disabled_sites') ?? ''}`;
  if (!cache.has(key))
    cache.set(key, withTimeout(check(listAnimeData, provider), false));
  return cache.get(key)!;
};

const CHECKED_KEY = 'adult_dub_checked';
const CHECK_AGAIN = 30 * 24 * 60 * 60 * 1000;
/** when each adult anime was checked, by AniList id */
const checked = (STORE.get(CHECKED_KEY) ?? {}) as Record<string, number>;
const waiting: Media[] = [];
let running = 0;

const checkWaiting = async () => {
  running += 1;
  for (let media = waiting.pop(); media; media = waiting.pop()) {
    const id = media.id!;
    if (isLatino(media) || Date.now() - (checked[id] ?? 0) < CHECK_AGAIN)
      continue;
    try {
      const match = await latinoHentai.match({
        titles: [media.title?.romaji ?? ''],
        index: 0,
        year: 0,
        isMovie: false,
        media,
      });
      const dub =
        match && (await withTimeout(latinoHentai.episode(match.id, 1, true), null));
      checked[id] = Date.now();
      STORE.set(CHECKED_KEY, checked);
      if (dub) setLatinoConfirmed(id, true);
    } catch (error) {
      // the site is down: the rest wait until their cards are seen again
      console.log(error);
      waiting.length = 0;
    }
  }
  running -= 1;
};

/**
 * LatinoHentai says that nearly all its anime are dubbed, so no list of titles
 * works for their "Latino" tag. The ones whose card is seen are checked, two at
 * a time and the last seen first (around 2 requests to the site each).
 */
export const checkAdultDub = (media: Media) => {
  if (!media.isAdult || !isLatinoSelected() || !isOn(latinoHentai)) return;
  waiting.push(media);
  if (running < 2) checkWaiting();
};
