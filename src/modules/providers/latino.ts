import AnimeAV1API from './animeav1';
import HenaoJaraAPI from './henaojara';
import LatAnimeAPI from './latanime';
import { byQuality, type EpisodeSource, GOOD } from './servers';

/**
 * "Latino" provider: combines several Español Latino sources and tries
 * them in order for every episode, until one has a good server:
 *   1. AnimeAV1 (DUB)  – exact match through MyAnimeList id
 *   2. LatAnime        – match by title / release year
 *   3. HenaoJara       – match by title ("... Latino" entries)
 *
 * The provider anime id is composite: "av1:<slug>|lat:<slug>|hj:<slug>"
 * (an id without prefixes is treated as an AnimeAV1 slug, for
 * matches remembered by older versions).
 */

const av1 = new AnimeAV1API();
const lat = new LatAnimeAPI();
const hj = new HenaoJaraAPI();

type SourceKey = 'av1' | 'lat' | 'hj';

const parseId = (id: string): Partial<Record<SourceKey, string>> => {
  if (!id.includes(':')) return { av1: id };

  const parts: Partial<Record<SourceKey, string>> = {};
  for (const part of id.split('|')) {
    const [key, ...rest] = part.split(':');
    if ((key === 'av1' || key === 'lat' || key === 'hj') && rest.length)
      parts[key] = rest.join(':');
  }
  return parts;
};

class LatinoAPI {
  searchInProvider = async (query: string): Promise<any[] | null> => {
    const [av1Results, latResults, hjResults] = await Promise.all([
      av1.searchInProvider(query),
      lat.searchInProvider(query),
      hj.searchInProvider(query),
    ]);

    return [
      ...(av1Results ?? []).map((result: any) => ({
        ...result,
        id: `av1:${result.id}`,
        title: `${result.title} · AnimeAV1`,
      })),
      ...(latResults ?? []).map((result) => ({
        ...result,
        id: `lat:${result.id}`,
        title: `${result.title} · LatAnime`,
      })),
      ...(hjResults ?? []).map((result) => ({
        ...result,
        id: `hj:${result.id}`,
        title: `${result.title} · HenaoJara`,
      })),
    ];
  };

  searchMatchInProvider = async (
    animeTitles: string[],
    index: number,
    releaseYear: number,
    malId?: number,
    isMovie: boolean = false,
  ): Promise<any | null> => {
    const [av1Match, latMatch, hjMatch] = await Promise.all([
      av1
        .searchMatchInProvider(animeTitles, index, releaseYear, malId)
        .catch(() => null),
      lat.searchMatchInProvider(animeTitles, releaseYear, isMovie),
      hj.searchMatchInProvider(animeTitles),
    ]);

    if (!av1Match && !latMatch && !hjMatch) return null;

    const ids = [
      av1Match ? `av1:${av1Match.id}` : null,
      latMatch ? `lat:${latMatch.id}` : null,
      hjMatch ? `hj:${hjMatch.id}` : null,
    ].filter(Boolean);

    const main = av1Match ?? latMatch ?? hjMatch;
    return {
      ...main,
      id: ids.join('|'),
      title: main.title,
    };
  };

  getEpisodeSource = async (
    providerAnimeId: string,
    episode: number,
    quick?: boolean,
  ): Promise<EpisodeSource | null> => {
    const ids = parseId(providerAnimeId);
    const sites = [
      ids.av1 && (() => av1.getEpisodeSource(ids.av1!, episode, 'DUB', quick)),
      ids.lat && (() => lat.getEpisodeSource(ids.lat!, episode, quick)),
      ids.hj && (() => hj.getEpisodeSource(ids.hj!, episode, quick)),
    ].filter((site) => !!site);

    const found: EpisodeSource[] = [];
    while (sites.length) {
      const source = await sites.shift()!();
      if (source) found.push(source);
      if (source && (quick || source.margin >= GOOD)) break;
    }
    const [best, ...slower] = found.sort((a, b) =>
      byQuality(a.sources[0], b.sources[0]),
    );
    if (!best) return null;

    return {
      ...best,
      // its own servers first, then the sites not asked yet
      more: async () => {
        const rest = (await Promise.all(sites.map((site) => site()))).filter(
          (source) => !!source,
        );
        const others = await Promise.all(
          [...slower, ...rest].map(async (source) => [
            ...source.sources,
            ...(await source.more()),
          ]),
        );
        return [...(await best.more()), ...others.flat()];
      },
    };
  };
}

export default LatinoAPI;
