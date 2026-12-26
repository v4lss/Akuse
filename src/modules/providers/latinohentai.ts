import type { IVideo } from '@consumet/extensions';
import axios from 'axios';

import { normalizeTitle } from '../latinoCatalog';
import { searchAllTitles } from './parallelSearch';
import { type EpisodeSource, pickServer, resolve } from './servers';

/**
 * LatinoHentai (https://latinohentai.com) – adult (+18) anime, some of it
 * dubbed in Latin Spanish:
 *
 *   - /buscar.php?q=<q>   -> /hentai/<slug> cards
 *   - /hentai/<slug>      -> one /ver/... link per episode (data-ep-num)
 *   - /ver/<episode>      -> its servers. Nearly all are labeled as Latino,
 *                            also the subtitled ones (see dubbedVideos)
 *
 * Playback uses direct files, Doodstream (mp4) or Voe.
 */

const BASE_URL = 'https://latinohentai.com';

/** in the name of a dubbed file: "[Audio Latino]", "[Audio Lat]" */
const DUBBED = /audio[^a-z0-9]*lat/i;

export interface LatinoHentaiResult {
  id: string;
  title: string;
  url: string;
}

/** AniList and the site split words differently: "Joshi Ochi", "Joshiochi" */
const comparable = (title: string) => normalizeTitle(title).replace(/ /g, '');

const decode = (text: string) =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

const getPage = async (path: string) =>
  String(
    (
      await axios.get(`${BASE_URL}${path}`, {
        timeout: 20000,
        responseType: 'text',
      })
    ).data,
  );

/**
 * videos of the Latin Spanish dub in an episode page. The site mixes them
 * with the subtitled ones, so what counts is the name of each file.
 */
const dubbedVideos = async (html: string): Promise<IVideo[]> => {
  const servers = [
    ...html.matchAll(
      /data-embed-url="([^"]+)"[^>]*?data-track-id="(\d+)"[^>]*?data-server-type="([^"]+)"/g,
    ),
  ];
  // direct files have no name: they go by the text of the page, which is about
  // the first servers (ids in a row). Those of the other audio came later
  const dubbedPage = /Ver [^<]*\(Audio Latino\)/i.test(html);
  const videos = await Promise.all(
    servers.map(async ([, embed, id, type], index) => {
      const url = decode(embed);
      if (type === 'direct') {
        if (!dubbedPage || Number(id) !== Number(servers[0][2]) + index)
          return null;
        // deleted files stay listed
        return axios.head(url, { timeout: 10000 }).then(
          () => ({ url, isM3U8: false }),
          () => null,
        );
      }
      const video = await resolve(url);
      return DUBBED.test(String(video?.title)) ? video : null;
    }),
  );
  return videos.filter((video) => !!video);
};

class LatinoHentaiAPI {
  search = async (query: string): Promise<LatinoHentaiResult[]> => {
    // the site leaves out the word after a "-", and "The Animation" is in so
    // many titles that it hides the one searched
    const html = await getPage(
      `/buscar.php?q=${encodeURIComponent(normalizeTitle(query))}`,
    );

    const results = new Map<string, LatinoHentaiResult>();
    const regex =
      /<a href="\/hentai\/([a-z0-9-]+)" class="lh-list-item">(?:(?!<\/a>)[\s\S])*?<h3[^>]*>([^<]+)<\/h3>/g;
    for (const [, slug, title] of html.matchAll(regex)) {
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

  /**
   * entries whose title is the same as one of the AniList titles. There can
   * be two (one with the dub, or left without episodes): "<slug>,<slug>"
   * @throws if the site can't be reached
   */
  searchMatchInProvider = async (
    animeTitles: string[],
  ): Promise<LatinoHentaiResult | null> => {
    const titles = animeTitles
      .filter(Boolean)
      .map(normalizeTitle)
      .filter(Boolean);
    const searchFor = searchAllTitles(titles, this.search);
    for (const title of titles) {
      const matches = (await searchFor(title)).filter(
        (result) => comparable(result.title) === comparable(title),
      );
      if (matches.length)
        return { ...matches[0], id: matches.map(({ id }) => id).join(',') };
    }
    return null;
  };

  getEpisodeSource = async (
    animeId: string,
    episode: number,
    quick?: boolean,
  ): Promise<EpisodeSource | null> => {
    try {
      const videos = await Promise.all(
        animeId.split(',').map(async (slug) => {
          const path = (await getPage(`/hentai/${slug}`)).match(
            new RegExp(`href="(/ver/[^"]+)"[^>]*data-ep-num="${episode}"`),
          )?.[1];
          return path ? dubbedVideos(await getPage(path)) : [];
        }),
      );
      const source = await pickServer(videos.flat(), quick);
      if (source) return source;

      console.log(`LatinoHentai: no dub for ${animeId} ${episode}`);
      return null;
    } catch (error) {
      console.log(error);
      return null;
    }
  };
}

export default LatinoHentaiAPI;
