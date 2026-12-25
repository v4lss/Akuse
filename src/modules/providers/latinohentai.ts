import axios from 'axios';

import { normalizeTitle } from '../latinoCatalog';
import { searchAllTitles } from './parallelSearch';
import { type EpisodeSource, pickServer } from './servers';

/**
 * LatinoHentai (https://latinohentai.com) – adult (+18) anime, some of it
 * dubbed in Latin Spanish:
 *
 *   - /buscar.php?q=<q>   -> /hentai/<slug> cards
 *   - /hentai/<slug>      -> one /ver/... link per episode (data-ep-num)
 *   - /ver/<episode>      -> its servers, grouped by language (data-lang:
 *                            "lat" dub; others are subtitles, raw or "pv",
 *                            a trailer)
 *
 * Playback uses direct files, Doodstream (mp4) or Voe.
 */

const BASE_URL = 'https://latinohentai.com';

export interface LatinoHentaiResult {
  id: string;
  title: string;
  url: string;
}

/** title without "Audio Latino", comparable with AniList */
const comparable = (title: string) =>
  normalizeTitle(title.replace(/\baudio\b/gi, ' '));

const decode = (text: string) =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

/** servers of the Latin Spanish dub in an episode page */
const dubbedServers = (html: string) =>
  html
    .split(/(?=data-lang=")/)
    .filter((block) => block.startsWith('data-lang="lat"'))
    .flatMap((block) => [
      ...block.matchAll(
        /data-embed-url="([^"]+)"[^>]*?data-server-type="([^"]+)"/g,
      ),
    ])
    .map(([, url, type]) => ({ url: decode(url), direct: type === 'direct' }));

class LatinoHentaiAPI {
  search = async (query: string): Promise<LatinoHentaiResult[]> => {
    const { data: html } = await axios.get(
      `${BASE_URL}/buscar.php?q=${encodeURIComponent(query)}`,
      { timeout: 20000, responseType: 'text' },
    );

    const results = new Map<string, LatinoHentaiResult>();
    const regex =
      /<a href="\/hentai\/([a-z0-9-]+)" class="lh-list-item">(?:(?!<\/a>)[\s\S])*?<h3[^>]*>([^<]+)<\/h3>/g;
    for (const [, slug, title] of String(html).matchAll(regex)) {
      if (!results.has(slug))
        results.set(slug, {
          id: slug,
          title: decode(title).trim(),
          url: `${BASE_URL}/hentai/${slug}`,
        });
    }
    return [...results.values()];
  };

  searchInProvider = async (
    query: string,
  ): Promise<LatinoHentaiResult[] | null> => {
    try {
      return await this.search(query);
    } catch (error) {
      console.log(error);
      return null;
    }
  };

  /** entry whose title is the same as one of the AniList titles */
  searchMatchInProvider = async (
    animeTitles: string[],
  ): Promise<LatinoHentaiResult | null> => {
    try {
      const searchFor = searchAllTitles(animeTitles, this.search);
      for (const animeTitle of animeTitles) {
        if (!animeTitle) continue;
        const target = comparable(animeTitle);
        if (!target) continue;

        const results = await searchFor(animeTitle);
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
    quick?: boolean,
  ): Promise<EpisodeSource | null> => {
    try {
      const get = async (path: string) =>
        String(
          (
            await axios.get(`${BASE_URL}${path}`, {
              timeout: 20000,
              responseType: 'text',
            })
          ).data,
        );

      const episodePath = (await get(`/hentai/${animeId}`)).match(
        new RegExp(`href="(/ver/[^"]+)"[^>]*data-ep-num="${episode}"`),
      )?.[1];
      if (!episodePath) return null;

      const source = await pickServer(
        dubbedServers(await get(episodePath)).map(({ url, direct }) =>
          direct ? { url, isM3U8: false } : url,
        ),
        quick,
      );
      if (source) return source;

      console.log(`LatinoHentai: no playable server for ${animeId} ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default LatinoHentaiAPI;
