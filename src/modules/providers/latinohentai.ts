import axios from 'axios';

import { normalizeTitle } from '../latinoCatalog';
import { extractDoodstream, isDoodstream } from './extractors';
import { searchAllTitles } from './parallelSearch';

/**
 * LatinoHentai (https://latinohentai.com) – adult (+18) anime, with
 * "... Audio Latino" entries (Latin Spanish dub). WordPress + DooPlay:
 *
 *   - /?s=<q>                          -> /hentai/<slug>/ links
 *   - /hentai/<slug>/                  -> its /episodio/... links
 *   - POST /wp-admin/admin-ajax.php    -> one embed per player option
 *     action=doo_player_ajax&post=<id>&nume=<n>&type=tv
 *
 * Playback uses Doodstream (direct mp4).
 */

const BASE_URL = 'https://latinohentai.com';
const MAX_OPTIONS = 4;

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
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"');

class LatinoHentaiAPI {
  search = async (query: string): Promise<LatinoHentaiResult[]> => {
    const { data: html } = await axios.get(
      `${BASE_URL}/?s=${encodeURIComponent(query)}`,
      { timeout: 20000, responseType: 'text' },
    );

    const results = new Map<string, LatinoHentaiResult>();
    const regex =
      /<a href="https:\/\/latinohentai\.com\/hentai\/([a-z0-9-]+-audio-latino)\/">([^<]+)<\/a>/g;
    for (const [, slug, title] of String(html).matchAll(regex)) {
      if (!results.has(slug))
        results.set(slug, {
          id: slug,
          title: decode(title).trim(),
          url: `${BASE_URL}/hentai/${slug}/`,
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

  /** latino entry whose title is the same as one of the AniList titles */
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
  ): Promise<any | null> => {
    try {
      const { data: page } = await axios.get(`${BASE_URL}/hentai/${animeId}/`, {
        timeout: 20000,
        responseType: 'text',
      });
      const episodeUrl = [
        ...String(page).matchAll(
          /href='(https:\/\/latinohentai\.com\/episodio\/[a-z0-9-]+\/)'/g,
        ),
      ]
        .map((match) => match[1])
        .find((url) =>
          new RegExp(`-0*${episode}-audio-latino/$`).test(url),
        );
      if (!episodeUrl) return null;

      const { data: episodePage } = await axios.get(episodeUrl, {
        timeout: 20000,
        responseType: 'text',
      });
      const post = String(episodePage).match(/data-post='(\d+)'/)?.[1];
      if (!post) return null;

      for (let option = 1; option <= MAX_OPTIONS; option += 1) {
        const { data } = await axios
          .post(
            `${BASE_URL}/wp-admin/admin-ajax.php`,
            new URLSearchParams({
              action: 'doo_player_ajax',
              post,
              nume: String(option),
              type: 'tv',
            }).toString(),
            {
              timeout: 20000,
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            },
          )
          .catch(() => ({ data: null }));
        const embed: string | undefined = data?.embed_url;
        if (!embed || !isDoodstream(embed)) continue;

        const url = await extractDoodstream(embed).catch(() => null);
        if (url)
          return {
            sources: [{ url, quality: 'default', isM3U8: false }],
            subtitles: [],
          };
      }

      console.log(`LatinoHentai: no playable server for ${animeId} ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default LatinoHentaiAPI;
