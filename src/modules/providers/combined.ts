import Store from 'electron-store';

import type { Media } from '../../types/anilistGraphQLTypes';
import { isLatino } from '../latinoCatalog';
import { byQuality, type EpisodeSource, GOOD } from './servers';

const STORE = new Store();

// how long to wait for the slowest sites (ms)
const PATIENCE = 8000;
/** it is known to be dubbed: the slow one may be the site that has it */
const PATIENCE_FOR_LATINO = 20000;
/** once another site has the anime */
const LATE = 4000;

/** an anime as AniList describes it */
export interface WantedAnime {
  titles: string[];
  /** which of the results with the same title */
  index: number;
  year: number;
  malId?: number;
  isMovie: boolean;
  media: Media;
}

export interface Source {
  /** null if the site can't be reached */
  search: (query: string) => Promise<any[] | null>;
  /**
   * `partial` when some of its sites did not answer
   * @throws if the site can't be reached
   */
  match: (anime: WantedAnime) => Promise<any | null>;
  episode: (
    id: string,
    episode: number,
    quick?: boolean,
  ) => Promise<EpisodeSource | null>;
}

export interface Site extends Source {
  key: string;
  name: string;
}

/** the viewer can turn sites off in Settings */
export const isOn = ({ key }: Site) =>
  !((STORE.get('disabled_sites') as string[] | undefined) ?? []).includes(key);

/** the ones turned on; all of them if none is */
const inUse = (all: Site[]) => {
  const on = all.filter(isOn);
  return on.length ? on : all;
};

/**
 * Several sites as one source, tried in order for every episode until one has
 * a good server. The anime id joins the ones of its sites:
 * "av1:<slug>|lat:<slug>" (older versions remember only the slug of the first).
 */
export const combine = (all: Site[]): Source => ({
  search: async (query) => {
    const sites = inUse(all);
    const results = await Promise.all(sites.map((site) => site.search(query)));
    if (results.every((result) => !result)) return null;
    return results.flatMap((result, index) =>
      (result ?? []).map((anime) => ({
        ...anime,
        id: `${sites[index].key}:${anime.id}`,
        title: `${anime.title} · ${sites[index].name}`,
      })),
    );
  },

  match: async (anime) => {
    const sites = inUse(all);
    const searches = sites.map((site) => site.match(anime));
    let timer: ReturnType<typeof setTimeout>;
    const tooSlow = new Promise<never>((_resolve, reject) => {
      const stopIn = (time: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => reject(new Error('The site is too slow')), time);
      };
      stopIn(isLatino(anime.media) ? PATIENCE_FOR_LATINO : PATIENCE);
      searches.forEach((search) =>
        search.then((found) => found && stopIn(LATE)).catch(() => undefined),
      );
    });
    const results = await Promise.allSettled(
      searches.map((search) => Promise.race([search, tooSlow])),
    );
    clearTimeout(timer!);
    if (results.every((result) => result.status === 'rejected'))
      throw (results[0] as PromiseRejectedResult).reason;
    const matches = results.flatMap((result, index) =>
      result.status === 'fulfilled' && result.value
        ? [{ ...result.value, id: `${sites[index].key}:${result.value.id}` }]
        : [],
    );
    if (!matches.length) return null;
    return {
      ...matches[0],
      id: matches.map(({ id }) => id).join('|'),
      partial: results.some(({ status }) => status === 'rejected'),
    };
  },

  episode: async (id, episode, quick) => {
    const parts = id.includes(':') ? id.split('|') : [`${all[0].key}:${id}`];
    const pending = inUse(all).flatMap(({ key, episode: getEpisode }) => {
      const part = parts.find((text) => text.startsWith(`${key}:`));
      return part ? [() => getEpisode(part.slice(key.length + 1), episode, quick)] : [];
    });

    const found: EpisodeSource[] = [];
    while (pending.length) {
      const source = await pending.shift()!();
      if (source) found.push(source);
      if (source && (quick || source.margin >= GOOD)) break;
    }
    const [best, ...slower] = found.sort((a, b) =>
      byQuality(a.sources[0], b.sources[0]),
    );
    if (!best) return null;

    return {
      ...best,
      // its own servers first, then the sites not asked yet
      more: async () => {
        const rest = (await Promise.all(pending.map((site) => site()))).filter(
          (source) => !!source,
        );
        const others = await Promise.all(
          [...slower, ...rest].map(async (source) => [
            ...source.sources,
            ...(await source.more()),
          ]),
        );
        return [...(await best.more()), ...others.flat()];
      },
    };
  },
});
