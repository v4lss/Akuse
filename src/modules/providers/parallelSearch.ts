import { normalizeTitle } from '../latinoCatalog';

/**
 * Starts the searches for every title at once (at most PARALLEL at a
 * time, repeated titles only once) instead of one after another.
 * Matching still goes through the titles in order: `get(title)` waits
 * only for that title's search, so the first matching title wins as
 * before, but an anime missing from a site no longer costs one full
 * request per title (10-20 titles: several seconds).
 */

const PARALLEL = 6;

export const searchAllTitles = <T,>(
  titles: string[],
  search: (query: string) => Promise<T[]>,
) => {
  const queries = [
    ...new Set(titles.filter(Boolean).map((title) => title.trim())),
  ];
  const results = new Map<string, Promise<T[]>>();

  let running = 0;
  const waiting: (() => void)[] = [];
  let failed = 0;
  // counted before any await, or every search would see a free slot
  const slot = async () => {
    if (running < PARALLEL) running += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
  };

  for (const query of queries) {
    results.set(
      query,
      (async () => {
        await slot();
        try {
          return await search(query);
        } catch (error) {
          failed += 1;
          // every search failed: the site is down, not "no results"
          if (failed === queries.length) throw error;
          return [];
        } finally {
          const next = waiting.shift();
          if (next) next();
          else running -= 1;
        }
      })(),
    );
  }

  return (title: string): Promise<T[]> =>
    results.get(title.trim()) ?? Promise.resolve([]);
};

const together = (title: string) => title.replace(/ /g, '');

/** Japanese is written in several ways: "wo" or "o", "Hōkoku" or "Houkoku" */
const romaji = (title: string) =>
  together(title.replace(/\bwo\b/g, 'o'))
    .replace(/ou|oo/g, 'o')
    .replace(/([aeiu])\1/g, '$1');

/** what tells a season from another: numbers, and an "S" or a "GX" on its own */
const marks = (title: string) =>
  title
    .split(' ')
    .filter((word) => /\d|^[ivx]+$|^[^aeiou]+$|^a$/.test(word))
    .join(' ');

/** whether changing, adding or taking out these letters makes them the same */
const within = (a: string, b: string, letters: number): boolean => {
  if (a === b) return true;
  if (!letters) return false;
  let same = 0;
  while (a[same] === b[same]) same += 1;
  const [restA, restB] = [a.slice(same), b.slice(same)];
  return (
    within(restA.slice(1), restB.slice(1), letters - 1) ||
    within(restA.slice(1), restB, letters - 1) ||
    within(restA, restB.slice(1), letters - 1)
  );
};

/** the same title (from normalizeTitle) spelled another way: one letter in every 20 */
export const almostSame = (a: string, b: string) => {
  const [first, second] = [romaji(a), romaji(b)];
  return (
    marks(a) === marks(b) &&
    within(first, second, Math.floor(second.length / 20))
  );
};

/**
 * The first result with one of these titles that `fits`. When there is none, one
 * spelled another way, among what the site has for the longest word: most
 * sites only find the exact text.
 * @throws if the site can't be reached
 */
export const matchByTitle = async <T extends { id: string; title: string }>(
  titles: string[],
  search: (query: string) => Promise<T[]>,
  {
    comparable = normalizeTitle,
    fits = () => true,
  }: {
    comparable?: (title: string) => string;
    fits?: (result: T) => boolean | Promise<boolean>;
  } = {},
): Promise<T | null> => {
  const checked = new Set<string>();
  const pick = async (results: T[], isIt: (title: string) => boolean) => {
    for (const result of results) {
      if (checked.has(result.id) || !isIt(comparable(result.title))) continue;
      checked.add(result.id);
      if (await fits(result)) return result;
    }
    return null;
  };

  const searchFor = searchAllTitles(titles, search);
  const targets = new Set<string>();
  for (const title of titles) {
    const target = normalizeTitle(title ?? '');
    if (!target) continue;
    targets.add(target);
    // the sites split words differently: "Joshi Ochi", "Joshiochi"
    const match = await pick(
      await searchFor(title),
      (other) => together(other) === together(target),
    );
    if (match) return match;
  }

  const [word] = [...targets]
    .slice(0, 1)
    .flatMap((title) => title.split(' '))
    .sort((a, b) => b.length - a.length);
  if (!word) return null;
  return pick(await search(word).catch(() => []), (other) =>
    [...targets].some((target) => almostSame(other, target)),
  );
};
