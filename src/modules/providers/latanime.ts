import axios from 'axios';
import { searchAllTitles } from './parallelSearch';
import { load } from 'cheerio';

import { extractMp4Upload, extractPixeldrain, extractVoe } from './extractors';

/**
 * LatAnime (https://latanime.org) – anime in Español Latino
 * (it also has Castellano / Catalán entries, which are filtered out).
 *
 *   - /buscar?q=<q>                      -> search results (title, language, year)
 *   - /ver/<slug>-episodio-<n>           -> episode page: servers (base64) + direct links
 *
 * Playback uses MP4Upload (direct .mp4), Pixeldrain (public file API) or Voe.
 */

const BASE_URL = 'https://latanime.org';

export interface LatAnimeResult {
  id: string;
  title: string;
  url: string;
  image?: string;
  language: string;
  year?: number;
}

const normalize = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(latino|castellano|catalan|1080p|s1)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const decodeBase64 = (value: string) => {
  try {
    return Buffer.from(value, 'base64').toString('utf-8');
  } catch {
    return '';
  }
};

/** anime cards of a listing page (search results or catalog) */
const parseListing = (html: string): LatAnimeResult[] => {
    const $ = load(String(html));

    const results: LatAnimeResult[] = [];
    $('a[href*="/anime/"]').each((_, element) => {
      const url = $(element).attr('href') ?? '';
      const title = $(element).find('h3, h2').first().text().trim();
      if (!title) return;

      const spans = $(element).find('.seriedetails span');
      const language = spans.first().text().trim();
      const year = Number(spans.last().text().trim().match(/\d{4}/)?.[0]);

      results.push({
        id: url.split('/anime/')[1]?.replace(/\/$/, '') ?? '',
        title,
        url,
        image: $(element).find('img').attr('src'),
        language,
        year: Number.isNaN(year) ? undefined : year,
      });
    });

    return results.filter(
      (result) =>
        result.id &&
        (/latino/i.test(result.language) || /-latino$/.test(result.id)),
    );
};

class LatAnimeAPI {
  search = async (query: string): Promise<LatAnimeResult[]> => {
    const { data: html } = await axios.get(
      `${BASE_URL}/buscar?q=${encodeURIComponent(query)}`,
      { timeout: 20000, responseType: 'text' },
    );
    return parseListing(html);
  };

  searchInProvider = async (query: string): Promise<LatAnimeResult[] | null> => {
    try {
      return await this.search(query);
    } catch (error) {
      console.log(error);
      return null;
    }
  };

  /**
   * LatAnime has no MyAnimeList ids: match by title, then by
   * release year + same title start (e.g. "Jujutsu Kaisen S2 Latino").
   */
  searchMatchInProvider = async (
    animeTitles: string[],
    releaseYear: number,
    isMovie: boolean,
  ): Promise<LatAnimeResult | null> => {
    try {
      const searchFor = searchAllTitles(animeTitles, this.search);
      for (const animeTitle of animeTitles) {
        if (!animeTitle) continue;

        const results = await searchFor(animeTitle);
        if (results.length === 0) continue;

        const target = normalize(animeTitle);

        // same title: prefer the same release year, but the year shown
        // can be the one of the dub, so accept a single title match too
        const sameTitle = results.filter(
          (result) => normalize(result.title) === target,
        );
        const exact =
          sameTitle.find((result) => result.year === releaseYear) ??
          (sameTitle.length === 1 ? sameTitle[0] : undefined);
        if (exact) return exact;

        if (!releaseYear) continue;

        const prefix = target.split(' ').slice(0, 2).join(' ');
        const sameYear = results.filter(
          (result) =>
            result.year === releaseYear &&
            normalize(result.title).startsWith(prefix) &&
            /movie|pelicula/i.test(result.title) === isMovie,
        );
        if (sameYear.length === 1) return sameYear[0];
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
        `${BASE_URL}/ver/${animeId}-episodio-${episode}`,
        { timeout: 20000, responseType: 'text' },
      );
      const $ = load(String(html));

      const players = $('[data-player]')
        .map((_, element) => decodeBase64($(element).attr('data-player') ?? ''))
        .get()
        .filter((url: string) => url.startsWith('http'));

      const directLinks = $('a.direct-link')
        .map((_, element) => $(element).attr('href') ?? '')
        .get();

      // 1. MP4Upload
      const mp4upload = players.find((url: string) =>
        url.includes('mp4upload.com'),
      );
      if (mp4upload) {
        const videoUrl = await extractMp4Upload(mp4upload);
        if (videoUrl)
          return {
            sources: [{ url: videoUrl, quality: 'default', isM3U8: false }],
            subtitles: [],
          };
      }

      // 2. Pixeldrain
      for (const link of directLinks) {
        const videoUrl = await extractPixeldrain(link);
        if (videoUrl)
          return {
            sources: [{ url: videoUrl, quality: 'default', isM3U8: false }],
            subtitles: [],
          };
      }

      // 3. Voe (some series only have it besides hosts we can't play)
      const voe = players.find((url: string) => url.includes('voe.sx'));
      const video = voe && (await extractVoe(voe));
      if (video)
        return {
          sources: [{ url: video.url, quality: 'default', isM3U8: video.isM3U8 }],
          subtitles: [],
        };

      console.log(`LatAnime: no playable server for ${animeId} episode ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default LatAnimeAPI;
