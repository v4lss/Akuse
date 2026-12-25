
import { ListAnimeData } from '../../types/anilistAPITypes';
import { animeCustomTitles } from '../animeCustomTitles';
import { getParsedAnimeTitles } from '../utils';
import AnimeAV1API from './animeav1';
import LatinoAPI from './latino';
import HentaiLAAPI from './hentaila';
import LatinoHentaiAPI from './latinohentai';
import { getActiveSource } from '../sourceOverride';

/**
 * Sources (all in Spanish):
 *  - LATINO        Latin Spanish dub (AnimeAV1 DUB + LatAnime + HenaoJara)
 *  - ANIMEAV1_SUB  Spanish subtitles
 *  - LATINOHENTAI / HENTAILA  the same two for adult (+18) anime
 */


export const searchInProvider = async (query: string) => {
  switch (getActiveSource()) {
    case 'LATINO':
      return new LatinoAPI().searchInProvider(query);
    case 'ANIMEAV1_SUB':
      return new AnimeAV1API().searchInProvider(query);
    case 'HENTAILA':
      return new HentaiLAAPI().searchInProvider(query);
    case 'LATINOHENTAI':
      return new LatinoHentaiAPI().searchInProvider(query);
  }
  return null;
};

export const searchAutomaticMatchInProvider = async (
  listAnimeData: ListAnimeData,
  episode: number,
  source: string = getActiveSource(),
) => {
  const customTitle =
    animeCustomTitles[source] &&
    animeCustomTitles[source][listAnimeData.media?.id!];
  const animeTitles = getParsedAnimeTitles(listAnimeData.media);
  if (customTitle) animeTitles.unshift(customTitle.title);
  const index = customTitle ? customTitle.index : 0;
  const year = listAnimeData.media.startDate?.year ?? 0;

  switch (source) {
    case 'LATINO':
      return new LatinoAPI().searchMatchInProvider(
        animeTitles,
        index,
        year,
        listAnimeData.media.idMal,
        listAnimeData.media.format === 'MOVIE',
      );
    case 'ANIMEAV1_SUB':
      return new AnimeAV1API().searchMatchInProvider(
        animeTitles,
        index,
        year,
        listAnimeData.media.idMal,
      );
    case 'HENTAILA':
      return new HentaiLAAPI().searchMatchInProvider(animeTitles);
    case 'LATINOHENTAI':
      return new LatinoHentaiAPI().searchMatchInProvider(animeTitles);
  }
  return null;
};

export const getSourceFromProvider = async (
  providerAnimeId: string,
  episode: number,
  source: string = getActiveSource(),
  /** only find out whether it can be played, without testing the servers */
  quick: boolean = false,
) => {
  switch (source) {
    case 'LATINO':
      return new LatinoAPI().getEpisodeSource(providerAnimeId, episode, quick);
    case 'ANIMEAV1_SUB':
      return new AnimeAV1API().getEpisodeSource(providerAnimeId, episode, 'SUB', quick);
    case 'HENTAILA':
      return new HentaiLAAPI().getEpisodeSource(providerAnimeId, episode, quick);
    case 'LATINOHENTAI':
      return new LatinoHentaiAPI().getEpisodeSource(providerAnimeId, episode, quick);
  }
  return null;
};
