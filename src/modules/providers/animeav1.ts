import axios from 'axios';

import { readPageData } from './devalue';
import { searchAllTitles } from './parallelSearch';
import { type EpisodeSource, pickServer } from './servers';

/**
 * AnimeAV1 (https://animeav1.com) – Spanish anime site with
 * "DUB" (Español Latino) and "SUB" (subtítulos en español) variants.
 *
 * The site is built with SvelteKit, so every page exposes its data at
 * `<page>/__data.json` (devalue-flattened). We use:
 *   - /catalogo/__data.json?search=<q>        -> search results
 *   - /media/<slug>/__data.json               -> media info (malId, episodes)
 *   - /media/<slug>/<ep>/__data.json          -> episode embeds (SUB / DUB)
 *
 * Playback uses the fastest server that akuse's own player can open
 * (servers.ts).
 */

const BASE_URL = 'https://animeav1.com';
const CDN_URL = 'https://cdn.animeav1.com';

export type AnimeAV1Variant = 'SUB' | 'DUB';

interface AV1SearchResult {
  id: string;
  title: string;
  slug: string;
  category?: { name?: string };
}

interface AV1Embed {
  server: string;
  url: string;
}

/** fetch a SvelteKit __data.json and return the merged page data */
const fetchPageData = async (path: string): Promise<any> => {
  const { data } = await axios.get(`${BASE_URL}${path}`, { timeout: 20000 });
  return readPageData(data);
};

const normalize = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const toUnifiedResult = (result: AV1SearchResult) => ({
  id: result.slug,
  title: result.title,
  url: `${BASE_URL}/media/${result.slug}`,
  image: `${CDN_URL}/covers/${result.id}.jpg`,
  type: result.category?.name,
});

class AnimeAV1API {
  search = async (query: string): Promise<AV1SearchResult[]> => {
    const data = await fetchPageData(
      `/catalogo/__data.json?search=${encodeURIComponent(query)}`,
    );
    return (data?.results ?? []) as AV1SearchResult[];
  };

  fetchMedia = async (slug: string): Promise<any> => {
    const data = await fetchPageData(`/media/${slug}/__data.json`);
    return data?.media ?? null;
  };

  searchInProvider = async (query: string): Promise<any[] | null> => {
    try {
      const results = await this.search(query);
      return results.map(toUnifiedResult);
    } catch (error) {
      console.log(error);
      return null;
    }
  };

  /**
   * Finds the AnimeAV1 entry for an AniList anime.
   * AnimeAV1 stores the MyAnimeList id, so when we know it the match is exact;
   * otherwise we fall back to title / release year matching.
   * @throws if the site can't be reached
   */
  searchMatchInProvider = async (
    animeTitles: string[],
    index: number,
    releaseDate: number,
    malId?: number,
  ): Promise<any | null> => {
    const checkedSlugs = new Set<string>();
    const titles = animeTitles.filter(Boolean);
    let searchFor: (title: string) => Promise<AV1SearchResult[]> = this.search;

    for (const [position, animeSearch] of titles.entries()) {
      // the first title is nearly always enough
      if (position === 1)
        searchFor = searchAllTitles(titles.slice(1), this.search);
      const results = await searchFor(animeSearch);
      if (results.length === 0) continue;

      // exact match through MyAnimeList id
      if (malId) {
        for (const result of results.slice(0, 6)) {
          if (checkedSlugs.has(result.slug)) continue;
          checkedSlugs.add(result.slug);

          const media = await this.fetchMedia(result.slug);
          if (media && Number(media.malId) === Number(malId))
            return toUnifiedResult(result);
        }
      }

      // fallback: same title
      const target = normalize(animeSearch);
      const sameTitle = results.filter(
        (result) => normalize(result.title) === target,
      );
      const animeResult = sameTitle[index] ?? null;

      if (animeResult) {
        if (releaseDate) {
          const media = await this.fetchMedia(animeResult.slug);
          const year = Number(String(media?.startDate ?? '').slice(0, 4));
          if (year && year !== releaseDate) continue;
        }
        return toUnifiedResult(animeResult);
      }
    }

    return null;
  };

  getEpisodeSource = async (
    animeId: string,
    episode: number,
    variant: AnimeAV1Variant,
    quick?: boolean,
  ): Promise<EpisodeSource | null> => {
    try {
      let data = await fetchPageData(
        `/media/${animeId}/${episode}/__data.json`,
      );
      // some movies are stored as episode 0
      if (!data?.embeds && episode === 1)
        data = await fetchPageData(`/media/${animeId}/0/__data.json`);

      const embeds: AV1Embed[] = data?.embeds?.[variant] ?? [];

      const source = await pickServer(
        embeds.map((embed) => embed?.url).filter(Boolean),
        quick,
      );
      if (source) return source;

      console.log(
        `AnimeAV1: no ${variant} playable server for ${animeId} episode ${episode}`,
      );
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default AnimeAV1API;
