import axios from 'axios';
import { load } from 'cheerio';

import { normalizeTitle } from '../latinoCatalog';
import { matchByTitle } from './parallelSearch';
import { type EpisodeSource, pickServer } from './servers';

/**
 * Anime-JL (https://www.anime-jl.net) – anime in Español Latino and with
 * subtitles. Every audio is an entry of its own: "Naruto Español Latino",
 * "Naruto Castellano", and "Naruto" for the subtitles.
 *
 *   - /animes?q=<q>                     -> search; genre[]=46 only the dubbed ones
 *   - /anime/<id>/<slug>/episodio-<n>   -> servers: video[0] = '<iframe src="...
 */

const BASE_URL = 'https://www.anime-jl.net';

export interface AnimeJLResult {
  id: string;
  title: string;
  url: string;
  isMovie: boolean;
}

/** title without "Español" or notes like "(Sin Censura)", comparable with AniList */
export const comparable = (title: string) =>
  normalizeTitle(title.replace(/español|\((?!\d{4}\))[^)]*\)/gi, ' '));

/** the site looks for the exact text, and writes the seasons as "Temporada 2" */
const toQuery = (title: string) =>
  title
    .replace(/×/g, 'x')
    .replace(
      /\b(\d+)(?:st|nd|rd|th) season\b|\bseason (\d+)\b|\b(\d)$/i,
      (_, ordinal, number, last) => `Temporada ${ordinal ?? number ?? last}`,
    );

class AnimeJLAPI {
  constructor(private audio: 'LATINO' | 'SUB' = 'LATINO') {}

  search = async (query: string): Promise<AnimeJLResult[]> => {
    const dubbed = this.audio === 'LATINO';
    const { data: html } = await axios.get(
      `${BASE_URL}/animes?${dubbed ? 'genre%5B%5D=46&' : ''}q=${encodeURIComponent(toQuery(query))}`,
      { timeout: 20000, responseType: 'text' },
    );
    const $ = load(String(html));
    return $('article.Anime')
      .map((_, card) => {
        const url = $(card).find('a').attr('href') ?? '';
        return {
          id: url.split('/anime/')[1],
          title: $(card).find('h3').text().trim(),
          url,
          isMovie: $(card).find('.Type').text() === 'Pelicula',
        };
      })
      .get()
      .filter(({ id, title }) =>
        dubbed
          ? id && /latino/i.test(title)
          : id && !/latino|castellano|español/i.test(title),
      );
  };

  searchInProvider = async (query: string): Promise<AnimeJLResult[] | null> => {
    try {
      return await this.search(query);
    } catch (error) {
      console.log(error);
      return null;
    }
  };

  /**
   * entry whose title is the same as one of the AniList titles
   * @throws if the site can't be reached
   */
  searchMatchInProvider = (
    animeTitles: string[],
    _releaseYear: number,
    isMovie: boolean,
  ): Promise<AnimeJLResult | null> =>
    matchByTitle(animeTitles, this.search, {
      comparable,
      fits: (result) => result.isMovie === isMovie,
    });

  getEpisodeSource = async (
    animeId: string,
    episode: number,
    quick?: boolean,
  ): Promise<EpisodeSource | null> => {
    try {
      const { data: html } = await axios.get(
        `${BASE_URL}/anime/${animeId}/episodio-${episode}`,
        { timeout: 20000, responseType: 'text' },
      );
      const servers = [
        ...String(html).matchAll(/video\[\d+\] = '<iframe src="([^"]+)"/g),
      ].map((match) => match[1]);

      const source = await pickServer(servers, quick);
      if (source) return source;

      console.log(`Anime-JL: no playable server for ${animeId} ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default AnimeJLAPI;
