import axios from 'axios';
import { load } from 'cheerio';

import { matchByTitle } from './parallelSearch';
import { type EpisodeSource, pickServer } from './servers';

/**
 * TioAnime (https://tioanime.com) – anime with Spanish subtitles, and its
 * adult (+18) site, TioHentai (https://tiohentai.com).
 *
 *   - /directorio?q=<q>        -> search results
 *   - /anime/<slug>, /hentai/  -> page of the anime, with its year (not in TioHentai)
 *   - /ver/<slug>-<n>          -> servers: videos = [["Mega","https://..."], ...]
 */

export interface TioAnimeResult {
  id: string;
  title: string;
  url: string;
}

class TioAnimeAPI {
  constructor(
    private site = 'https://tioanime.com',
    /** where the page of each anime is */
    private folder = '/anime/',
  ) {}

  getPage = async (path: string) =>
    String(
      (
        await axios.get(`${this.site}${path}`, {
          timeout: 20000,
          responseType: 'text',
        })
      ).data,
    );

  search = async (query: string): Promise<TioAnimeResult[]> => {
    const words = encodeURIComponent(query.replace(/×/g, 'x'));
    const $ = load(await this.getPage(`/directorio?q=${words}`));
    return $(`article a[href^="${this.folder}"]`)
      .map((_, link) => {
        const path = $(link).attr('href') ?? '';
        return {
          id: path.replace(this.folder, ''),
          title: $(link).find('h3').text().trim(),
          url: `${this.site}${path}`,
        };
      })
      .get();
  };

  searchInProvider = async (query: string): Promise<TioAnimeResult[] | null> => {
    try {
      return await this.search(query);
    } catch (error) {
      console.log(error);
      return null;
    }
  };

  /**
   * entry with one of the AniList titles and the same year: a remake can have
   * the title of the original, and a movie the one of its series
   * @throws if the site can't be reached
   */
  searchMatchInProvider = async (
    animeTitles: string[],
    releaseYear: number,
  ): Promise<TioAnimeResult | null> =>
    matchByTitle(animeTitles, this.search, {
      fits: async ({ id }) => {
        const $ = load(await this.getPage(`${this.folder}${id}`));
        const year = Number($('h1.title + .meta .year').text());
        return !year || !releaseYear || year === releaseYear;
      },
    });

  getEpisodeSource = async (
    animeId: string,
    episode: number,
    quick?: boolean,
  ): Promise<EpisodeSource | null> => {
    try {
      const html = await this.getPage(`/ver/${animeId}-${episode}`);
      const videos: [name: string, url: string][] = JSON.parse(
        html.match(/var videos = (\[\[.*?\]\]);/)?.[1] ?? '[]',
      );
      const source = await pickServer(
        videos.map(([, url]) => url),
        quick,
      );
      if (source) return source;

      console.log(`${this.site}: no playable server for ${animeId} ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default TioAnimeAPI;
