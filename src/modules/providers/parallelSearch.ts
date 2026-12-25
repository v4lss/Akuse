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
