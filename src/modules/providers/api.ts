import { ListAnimeData } from '../../types/anilistAPITypes';
import { Media } from '../../types/anilistGraphQLTypes';
import { animeCustomTitles } from '../animeCustomTitles';
import { getAnimeInfo } from '../anilist/anilistApi';
import { getActiveSource } from '../sourceOverride';
import {
  getAvailableEpisodes,
  getParsedAnimeTitles,
  getPrequel,
} from '../utils';
import AnimeAV1API, { type AnimeAV1Variant } from './animeav1';
import AnimeJLAPI from './animejl';
import { combine, isOn, type Site, type Source } from './combined';
import HenaoJaraAPI from './henaojara';
import HentaiLAAPI from './hentaila';
import LatAnimeAPI from './latanime';
import LatinoHentaiAPI from './latinohentai';
import TioAnimeAPI from './tioanime';
import type { EpisodeSource } from './servers';

const av1 = new AnimeAV1API();

// AniList also has titles in other alphabets: only their loose Latin words
// would be compared, and "ΚΥΝΗΓΟΣ... KIMETSU NO YAIBA" is a movie, not the series
const OTHER_ALPHABET = /(?!\p{Script=Latin})\p{L}/u;
const latin = (titles: string[]) =>
  titles.filter((title) => title && !OTHER_ALPHABET.test(title));

/**
 * AnimeAV1 has some seasons in the entry of the one before, after its episodes:
 * the 25 of "Haikyuu!! To the Top" are 13 and 12. The id of the second one says
 * how many come first: "haikyuu-to-the-top+13"
 */
const matchInPrequel = async (media: Media) => {
  const own = getAvailableEpisodes(media);
  // cards come without related anime
  const prequel = getPrequel(
    media.relations ? media : await getAnimeInfo(media.id!),
  );
  const before = prequel?.episodes;
  if (!own || !before || media.format === 'MOVIE') return null;

  const match = await av1.searchMatchInProvider(
    latin(getParsedAnimeTitles(prequel)),
    0,
    prequel.startDate?.year ?? 0,
    prequel.idMal,
  );
  if (!match) return null;
  const { episodes } = await av1.fetchMedia(match.id);
  const last = Math.max(...episodes.map(({ number }: any) => number));
  // a new episode takes some hours to be there
  return last > before && last >= before + own - 1
    ? { ...match, id: `${match.id}+${before}` }
    : null;
};

const animeAV1 = (variant: AnimeAV1Variant): Site => ({
  key: 'av1',
  name: 'AnimeAV1',
  search: av1.searchInProvider,
  match: async ({ titles, index, year, malId, media }) =>
    (await av1.searchMatchInProvider(latin(titles), index, year, malId)) ??
    matchInPrequel(media),
  episode: (id, episode, quick) => {
    const [slug, before = 0] = id.split('+');
    return av1.getEpisodeSource(slug, episode + Number(before), variant, quick);
  },
});

/** a site without MyAnimeList ids: its anime are found by title */
const byTitle = (
  key: string,
  name: string,
  api: {
    searchInProvider: Source['search'];
    searchMatchInProvider: (
      titles: string[],
      year: number,
      isMovie: boolean,
    ) => Promise<any | null>;
    getEpisodeSource: (
      id: string,
      episode: number,
      quick?: boolean,
    ) => Promise<EpisodeSource | null>;
  },
): Site => ({
  key,
  name,
  search: api.searchInProvider,
  match: ({ titles, year, isMovie }) =>
    api.searchMatchInProvider(latin(titles), year, isMovie),
  episode: api.getEpisodeSource,
});

const latAnime = byTitle('lat', 'LatAnime', new LatAnimeAPI());
const henaoJara = byTitle('hj', 'HenaoJara', new HenaoJaraAPI());
const animeJL = byTitle('jl', 'Anime-JL', new AnimeJLAPI());
const animeJLSub = byTitle('jl', 'Anime-JL', new AnimeJLAPI('SUB'));
const tioAnime = byTitle('tio', 'TioAnime', new TioAnimeAPI());
const tioHentai = byTitle(
  'th',
  'TioHentai',
  new TioAnimeAPI('https://tiohentai.com', '/hentai/'),
);
const hentaiLA = byTitle('la', 'HentaiLA', new HentaiLAAPI());
export const latinoHentai = byTitle('lh', 'LatinoHentai', new LatinoHentaiAPI());

/** all in Spanish: Latin dub and subtitles, and the same two for adult anime */
const SITES_OF: Record<string, Site[]> = {
  LATINO: [animeAV1('DUB'), latAnime, henaoJara, animeJL],
  ANIMEAV1_SUB: [animeAV1('SUB'), tioAnime, animeJLSub],
  // AniList marks as adult some series that are only in the general sites
  LATINOHENTAI: [latinoHentai, animeAV1('DUB'), animeJL],
  HENTAILA: [hentaiLA, tioHentai, animeAV1('SUB'), tioAnime, animeJLSub],
};
const SOURCES: Record<string, Source> = Object.fromEntries(
  Object.entries(SITES_OF).map(([name, sites]) => [name, combine(sites)]),
);

/** each site once, with what it has */
export const SITES: { site: Site; audio: string; adult?: boolean }[] = [
  { site: animeAV1('DUB'), audio: 'Latino and subtitled' },
  { site: latAnime, audio: 'Latino' },
  { site: henaoJara, audio: 'Latino' },
  { site: animeJL, audio: 'Latino and subtitled' },
  { site: tioAnime, audio: 'Subtitled' },
  { site: latinoHentai, audio: 'Latino', adult: true },
  { site: hentaiLA, audio: 'Subtitled', adult: true },
  { site: tioHentai, audio: 'Subtitled', adult: true },
];

/** without this site some audio would have none left */
export const isLastSite = (key: string) =>
  Object.values(SITES_OF).some((sites) => {
    const on = sites.filter(isOn);
    return on.length === 1 && on[0].key === key;
  });

export const searchInProvider = async (query: string) =>
  SOURCES[getActiveSource()]?.search(query) ?? null;

export const searchAutomaticMatchInProvider = async (
  listAnimeData: ListAnimeData,
  source: string,
) => {
  const customTitle =
    animeCustomTitles[source] &&
    animeCustomTitles[source][listAnimeData.media?.id!];
  const titles = getParsedAnimeTitles(listAnimeData.media);
  if (customTitle) titles.unshift(customTitle.title);

  return (
    SOURCES[source]?.match({
      titles,
      index: customTitle ? customTitle.index : 0,
      year: listAnimeData.media.startDate?.year ?? 0,
      malId: listAnimeData.media.idMal,
      isMovie: listAnimeData.media.format === 'MOVIE',
      media: listAnimeData.media,
    }) ?? null
  );
};

export const getSourceFromProvider = async (
  providerAnimeId: string,
  episode: number,
  source: string = getActiveSource(),
  /** only find out whether it can be played, without testing the servers */
  quick: boolean = false,
) => SOURCES[source]?.episode(providerAnimeId, episode, quick) ?? null;
