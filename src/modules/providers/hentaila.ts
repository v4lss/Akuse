import axios from 'axios';

import { normalizeTitle } from '../latinoCatalog';
import { searchAllTitles } from './parallelSearch';
import { extractMp4Upload } from './extractors';

/**
 * HentaiLA (https://hentaila.com) – adult (+18) anime, Spanish subtitles.
 * Used automatically for AniList entries marked as adult.
 *
 *   - /catalogo?search=<q>   -> results, inline as {id, title, ..., slug}
 *   - /media/<slug>/<n>      -> episode page, servers inline as
 *                               {server:"MP4Upload",url:"..."}
 *
 * Playback uses MP4Upload (direct mp4).
 */

const BASE_URL = 'https://hentaila.com';

export interface HentaiLAResult {
  id: string;
  title: string;
  url: string;
}

const unescape = (text: string) => {
  try {
    return JSON.parse(`"${text}"`);
  } catch {
    return text;
  }
};

class HentaiLAAPI {
  search = async (query: string): Promise<HentaiLAResult[]> => {
    const { data: html } = await axios.get(
      `${BASE_URL}/catalogo?search=${encodeURIComponent(query)}`,
      { timeout: 20000, responseType: 'text' },
    );

    const results = new Map<string, HentaiLAResult>();
    const regex =
      /\{id:"\d+",title:"((?:[^"\\]|\\.)*)",[\s\S]{0,3000}?slug:"([a-z0-9-]+)"/g;
    for (const [, title, slug] of String(html).matchAll(regex)) {
      if (!results.has(slug))
        results.set(slug, {
          id: slug,
          title: unescape(title),
          url: `${BASE_URL}/media/${slug}`,
        });
    }
    return [...results.values()];
  };

  searchInProvider = async (query: string): Promise<HentaiLAResult[] | null> => {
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
  ): Promise<HentaiLAResult | null> => {
    try {
      const searchFor = searchAllTitles(animeTitles, this.search);
      for (const animeTitle of animeTitles) {
        if (!animeTitle) continue;
        const target = normalizeTitle(animeTitle);
        if (!target) continue;

        const results = await searchFor(animeTitle);
        const match = results.find(
          (result) => normalizeTitle(result.title) === target,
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
      const { data: html } = await axios.get(
        `${BASE_URL}/media/${animeId}/${episode}`,
        { timeout: 20000, responseType: 'text' },
      );
      const embeds = [
        ...String(html).matchAll(
          /server:"MP4Upload",url:"(https:\/\/www\.mp4upload\.com\/embed-[^"]+)"/g,
        ),
      ].map((match) => match[1]);

      for (const embed of embeds) {
        const url = await extractMp4Upload(embed).catch(() => null);
        if (url)
          return {
            sources: [{ url, quality: 'default', isM3U8: false }],
            subtitles: [],
          };
      }

      console.log(`HentaiLA: no playable server for ${animeId} ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default HentaiLAAPI;
