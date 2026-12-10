import axios from 'axios';

import { extractMp4Upload, extractVoe } from './extractors';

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
 * Playback uses the MP4Upload server, whose embed page contains the
 * direct .mp4 file (played by akuse's own player).
 */

const BASE_URL = 'https://animeav1.com';
const CDN_URL = 'https://cdn.animeav1.com';
const MP4UPLOAD_HOST = 'mp4upload.com';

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

/**
 * Decode SvelteKit's devalue "flattened" format:
 * values are stored in an array and objects reference others by index.
 */
const unflatten = (data: any[]): any => {
  const hydrated: any[] = new Array(data.length);

  const hydrate = (index: number): any => {
    if (index === -1) return undefined; // UNDEFINED
    if (index === -3) return NaN;
    if (index === -4) return Infinity;
    if (index === -5) return -Infinity;
    if (index === -6) return -0;
    if (index < 0) return null;
    if (index in hydrated) return hydrated[index];

    const value = data[index];

    if (value === null || typeof value !== 'object') {
      hydrated[index] = value;
    } else if (Array.isArray(value)) {
      if (typeof value[0] === 'string') {
        // special types: ["Date", "..."], ["Set", ...], ["Map", ...], etc.
        const [type, ...rest] = value;
        switch (type) {
          case 'Date':
            hydrated[index] = new Date(rest[0]);
            break;
          case 'Set':
            hydrated[index] = new Set(rest.map(hydrate));
            break;
          case 'Map': {
            const map = new Map();
            hydrated[index] = map;
            for (let i = 0; i < rest.length; i += 2)
              map.set(hydrate(rest[i]), hydrate(rest[i + 1]));
            break;
          }
          default:
            hydrated[index] = rest[0];
        }
      } else {
        const arr: any[] = [];
        hydrated[index] = arr;
        for (const i of value) arr.push(hydrate(i));
      }
    } else {
      const obj: any = {};
      hydrated[index] = obj;
      for (const key of Object.keys(value)) obj[key] = hydrate(value[key]);
    }

    return hydrated[index];
  };

  return hydrate(0);
};

/** fetch a SvelteKit __data.json and return the merged page data */
const fetchPageData = async (path: string): Promise<any> => {
  const { data } = await axios.get(`${BASE_URL}${path}`, { timeout: 20000 });

  const result: any = {};
  for (const node of data?.nodes ?? []) {
    if (node?.type === 'data' && Array.isArray(node.data)) {
      Object.assign(result, unflatten(node.data));
    }
  }
  return result;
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
   */
  searchMatchInProvider = async (
    animeTitles: string[],
    index: number,
    releaseDate: number,
    malId?: number,
  ): Promise<any | null> => {
    try {
      const checkedSlugs = new Set<string>();

      for (const animeSearch of animeTitles) {
        if (!animeSearch) continue;

        const results = await this.search(animeSearch);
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
    } catch (error) {
      console.log(error);
      return null;
    }
  };

  getEpisodeSource = async (
    animeId: string,
    episode: number,
    variant: AnimeAV1Variant,
  ): Promise<any | null> => {
    try {
      let data = await fetchPageData(
        `/media/${animeId}/${episode}/__data.json`,
      );
      // some movies are stored as episode 0
      if (!data?.embeds && episode === 1)
        data = await fetchPageData(`/media/${animeId}/0/__data.json`);

      const embeds: AV1Embed[] = data?.embeds?.[variant] ?? [];

      // MP4Upload exposes the direct .mp4 file in its embed page,
      // so it can be played by akuse's own player.
      // The site also lists broken "embed-undef" links: skip them.
      const mp4upload = embeds.find(
        (embed) =>
          embed?.url?.includes(MP4UPLOAD_HOST) && !embed.url.includes('undef'),
      );

      const videoUrl = mp4upload && (await extractMp4Upload(mp4upload.url));
      if (videoUrl)
        return {
          sources: [{ url: videoUrl, quality: 'default', isM3U8: false }],
          subtitles: [],
        };

      // MP4Upload missing or broken (common on movies): try Voe
      const voe = embeds.find((embed) => embed?.server === 'Voe' && embed.url);
      const video = voe && (await extractVoe(voe.url));
      if (video)
        return {
          sources: [{ url: video.url, quality: 'default', isM3U8: video.isM3U8 }],
          subtitles: [],
        };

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
