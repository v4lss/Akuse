import Store from 'electron-store';

import dubbed from '../constants/dubbed.json';
import type { Media } from '../types/anilistGraphQLTypes';
import { invoke } from '@tauri-apps/api/core';
import { comparable as comparableJL } from './providers/animejl';
import { comparable } from './providers/henaojara';

/**
 * List of the animes that exist in Español Latino, used for the
 * "Latino" tag on anime cards.
 *
 * It comes from the "Latino" entries of LatAnime (~1000 animes), HenaoJara
 * (~300) and Anime-JL (~900), downloaded in the background and kept for 3
 * days. None has MyAnimeList ids, so animes are matched by (normalized) title.
 * Animes checked when opening their page are remembered too and take
 * priority over the catalog.
 *
 * To filter by language AniList needs ids: constants/dubbed.json has them
 * (`npm run dubbed`), and the ones found after that are added.
 */

const STORE = new Store();
const CATALOG_KEY = 'latino_catalog';
const CONFIRMED_KEY = 'latino_confirmed';
const MAX_AGE = 3 * 24 * 60 * 60 * 1000;
// bump when the sources or normalizeTitle change, so the stored list is made again
const CATALOG_VERSION = 4;

interface StoredCatalog {
  version?: number;
  updatedAt: number;
  titles: string[];
}

const ORDINALS: Record<string, string> = {
  first: '1',
  second: '2',
  third: '3',
  fourth: '4',
  fifth: '5',
  sixth: '6',
};

/** comparable title: lowercase, no accents/symbols, seasons as "s<n>" */
export const normalizeTitle = (title: string) =>
  ` ${title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')} `
    .replace(/\b(first|second|third|fourth|fifth|sixth) season\b/g, (_, n) => `s${ORDINALS[n]}`)
    .replace(/\b(\d+)(?:st|nd|rd|th) season\b/g, 's$1')
    .replace(/\b(?:season|temporada|part|parte|cour) (\d+)\b/g, 's$1')
    .replace(/\b(\d+)(?:st|nd|rd|th) (?:part|cour)\b/g, 's$1')
    .replace(
      /\b(latino|castellano|tv|the animation|netflix|crunchyroll|cr|hd)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    // "Boku no Hero Academia 2" (AniList) = "... S2" (LatAnime)
    .replace(/([a-z]) ([2-9])\s*$/, '$1 s$2')
    // "Record of Ragnarok II" (AniList) = "... Temporada 2" (Anime-JL)
    .replace(/ (ii|iii|iv)\s*$/, (_, n) => ` s${{ ii: 2, iii: 3, iv: 4 }[n as 'ii']}`)
    .replace(/\bs1\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

let titles: Set<string> | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const notify = () => {
  resultCache.clear();
  listeners.forEach((listener) => listener());
};

/** the catalogs are downloaded and parsed in Rust (src-tauri/src/scraping) */
const crawlCatalog = async (): Promise<string[]> => {
  const { latanime, henaojara, animejl } = await invoke<
    Record<'latanime' | 'henaojara' | 'animejl', string[]>
  >('spanish_dub_catalog');
  return [
    ...new Set([
      ...latanime.map(normalizeTitle),
      ...henaojara.map(comparable),
      ...animejl.map(comparableJL),
    ]),
  ].filter(Boolean);
};

/** loads the catalog (from the store, or downloads it); runs once */
export const loadLatinoCatalog = () => {
  if (loading) return loading;

  loading = (async () => {
    const stored = STORE.get(CATALOG_KEY) as StoredCatalog | undefined;
    if (stored?.titles?.length) {
      titles = new Set(stored.titles);
      notify();
      if (
        stored.version === CATALOG_VERSION &&
        Date.now() - stored.updatedAt < MAX_AGE
      )
        return;
    }

    try {
      const crawled = await crawlCatalog();
      // keep the old list if the site failed
      if (crawled.length < 100) return;
      STORE.set(CATALOG_KEY, {
        version: CATALOG_VERSION,
        updatedAt: Date.now(),
        titles: crawled,
      });
      titles = new Set(crawled);
      notify();
    } catch (error) {
      console.log(error);
    }
  })();

  return loading;
};

export const onLatinoCatalogChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** result of opening the anime page (exact check), kept between sessions */
// kept in memory: isLatino runs for every card
const confirmed = (STORE.get(CONFIRMED_KEY) ?? {}) as Record<string, boolean>;
const resultCache = new Map<number, boolean>();

export const setLatinoConfirmed = (anilistId: number, available: boolean) => {
  if (confirmed[anilistId] === available) return;
  // it may be in a source that is turned off now
  if (!available && (STORE.get('disabled_sites') as string[] | undefined)?.length) return;
  confirmed[anilistId] = available;
  STORE.set(CONFIRMED_KEY, confirmed);
  notify();
};

const getTitles = (media: Media) =>
  [
    media.title?.romaji,
    media.title?.english,
    media.title?.userPreferred,
    ...(media.synonyms ?? []),
  ].filter((title): title is string => !!title);

// the tag is only shown while the chosen source is Latino
let latinoSourceSelected = STORE.get('source_flag') === 'LATINO';

/** call after changing the source, so the cards show or hide the tag */
export const onSourceChanged = () => {
  latinoSourceSelected = STORE.get('source_flag') === 'LATINO';
  listeners.forEach((listener) => listener());
};

const dubbedIds = new Set<number>(dubbed);

const inCatalog = (media: Media) =>
  dubbedIds.has(media.id!) ||
  getTitles(media).some((title) => titles!.has(normalizeTitle(title)));

/** AniList ids of the anime known to be dubbed */
export const latinoIds = (): number[] => {
  const ids = new Set(dubbedIds);
  resultCache.forEach((latino, id) => latino && ids.add(id));
  Object.entries(confirmed).forEach(([id, latino]) =>
    latino ? ids.add(Number(id)) : ids.delete(Number(id)),
  );
  return [...ids];
};

/** whether the anime is known to be available in Español Latino */
export const isLatino = (media?: Media): boolean => {
  if (!media?.id || !latinoSourceSelected) return false;

  if (media.id in confirmed) return confirmed[media.id];

  if (!titles) return false;
  if (!resultCache.has(media.id))
    resultCache.set(media.id, inCatalog(media));
  return resultCache.get(media.id)!;
};

/**
 * instant answer for the anime page: true / false from a past check or the
 * catalog, null while the catalog is not loaded yet
 */
export const knownLatino = (media: Media): boolean | null => {
  if (media.id! in confirmed) return confirmed[media.id!];
  if (!titles) return null;
  return inCatalog(media);
};
