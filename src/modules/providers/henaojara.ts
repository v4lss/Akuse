import axios from 'axios';

import { normalizeTitle } from '../latinoCatalog';
import { searchAllTitles } from './parallelSearch';
import { extractMp4Upload, extractUqload } from './extractors';

/**
 * HenaoJara (https://henaojara.net) – anime in Español Latino, kept
 * as separate entries ("One Punch Man Latino", "Bleach Audio Latino").
 *
 *   - /animes?buscar=<q>        -> search results
 *   - /ver/<slug>-<n>           -> episode page (data-encrypt id)
 *   - POST /hj acc=opt&i=<id>   -> servers (urls hex-encoded)
 *
 * The /hj request needs a HenaoJara Referer: the main process adds it
 * (see main.ts). Playback uses MP4Upload (mp4) or Uqload (HLS).
 */

// the site moves between mirrors (vwv., ww1., ...): henaojara.net always
// redirects to the current one, so it is looked up once per session
const ENTRY_URL = 'https://henaojara.net/';
const FALLBACK_URL = 'https://ww1.henaojara.net';
let baseUrl: Promise<string> | null = null;

const getBaseUrl = () => {
  if (!baseUrl)
    baseUrl = axios
      .get(ENTRY_URL, { timeout: 15000, responseType: 'text' })
      .then((response) => {
        const finalUrl: string =
          response.request?.responseURL ?? response.request?.res?.responseUrl ?? '';
        return finalUrl ? new URL(finalUrl).origin : FALLBACK_URL;
      })
      .catch(() => FALLBACK_URL);
  return baseUrl;
};

export interface HenaoJaraResult {
  id: string;
  title: string;
  url: string;
}

const hexToText = (hex: string) => {
  try {
    return Buffer.from(hex, 'hex').toString('utf-8');
  } catch {
    return '';
  }
};

const isLatino = (result: HenaoJaraResult) =>
  /latino/i.test(result.title) || /latino/.test(result.id);

/** title without "Latino" / "Audio Latino", comparable with AniList */
const comparable = (title: string) =>
  normalizeTitle(title.replace(/\baudio\b/gi, ' '));

class HenaoJaraAPI {
  search = async (query: string): Promise<HenaoJaraResult[]> => {
    const base = await getBaseUrl();
    const { data: html } = await axios.get(
      `${base}/animes?buscar=${encodeURIComponent(query)}`,
      { timeout: 20000, responseType: 'text' },
    );

    const results = new Map<string, HenaoJaraResult>();
    const regex = /href="\.?\/?anime\/([a-z0-9-]+)"\s+title="Ver Anime (.*?) Online Gratis"/g;
    for (const match of String(html).matchAll(regex)) {
      const [, id, title] = match;
      if (!results.has(id))
        results.set(id, { id, title, url: `${base}/anime/${id}` });
    }
    return [...results.values()];
  };

  /** one page (24 entries) of every anime with "Latino" in the title */
  latinoCatalogPage = async (page: number): Promise<string[]> => {
    const base = await getBaseUrl();
    const { data: html } = await axios.get(
      `${base}/animes?buscar=latino&pag=${page}`,
      { timeout: 20000, responseType: 'text' },
    );
    const titles = [
      ...String(html).matchAll(/title="Ver Anime (.*?) Online Gratis"/g),
    ].map((match) => match[1]);
    return [...new Set(titles.filter((title) => /latino/i.test(title)))].map(
      comparable,
    );
  };

  searchInProvider = async (
    query: string,
  ): Promise<HenaoJaraResult[] | null> => {
    try {
      return (await this.search(query)).filter(isLatino);
    } catch (error) {
      console.log(error);
      return null;
    }
  };

  /** latino entry whose title is the same as one of the AniList titles */
  searchMatchInProvider = async (
    animeTitles: string[],
  ): Promise<HenaoJaraResult | null> => {
    try {
      const searchFor = searchAllTitles(animeTitles, this.search);
      for (const animeTitle of animeTitles) {
        if (!animeTitle) continue;
        const target = comparable(animeTitle);
        if (!target) continue;

        const results = (await searchFor(animeTitle)).filter(isLatino);
        const match = results.find(
          (result) => comparable(result.title) === target,
        );
        if (match) return match;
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
  ): Promise<any | null> => {
    try {
      const base = await getBaseUrl();
      const { data: html } = await axios.get(
        `${base}/ver/${animeId}-${episode}`,
        { timeout: 20000, responseType: 'text' },
      );
      const encrypted = String(html).match(
        /class="opt" data-encrypt="([0-9a-f]+)"/,
      )?.[1];
      if (!encrypted) return null;

      const { data: options } = await axios.post(
        `${base}/hj`,
        new URLSearchParams({ acc: 'opt', i: encrypted }).toString(),
        {
          timeout: 20000,
          responseType: 'text',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-Requested-With': 'XMLHttpRequest',
          },
        },
      );

      const servers = [...String(options).matchAll(/encrypt="([0-9a-f]+)"/g)]
        .map((match) => hexToText(match[1]))
        .filter(Boolean);

      // MP4Upload (direct .mp4) first, then Uqload (HLS)
      for (const server of servers.filter((url) => /mp4upload\.com/.test(url))) {
        const url = await extractMp4Upload(server).catch(() => null);
        if (url)
          return {
            sources: [{ url, quality: 'default', isM3U8: false }],
            subtitles: [],
          };
      }
      for (const server of servers.filter((url) => /uqload\./.test(url))) {
        const video = await extractUqload(server).catch(() => null);
        if (video)
          return {
            sources: [{ url: video.url, quality: 'default', isM3U8: video.isM3U8 }],
            subtitles: [],
          };
      }

      console.log(`HenaoJara: no playable server for ${animeId} ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default HenaoJaraAPI;
