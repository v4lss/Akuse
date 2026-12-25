import Store from 'electron-store';

import {
  AnimeData,
  CurrentListAnime,
  ListAnimeData,
  MostPopularAnime,
  TrendingAnime,
} from '../../types/anilistAPITypes';
import { AiringPage, AiringSchedule, Media, MediaListStatus} from '../../types/anilistGraphQLTypes';
import isAppImage from '../packaging/isAppImage';
import { getOptions, makeRequest } from '../requests';
import {
  deleteEntry,
  isAkuseAccount,
  listEntry,
  listRows,
  loadList,
  saveEntry,
  viewerInfo,
} from '../akuseAccount';
import { getOwnAnimes, isOwnAnime } from '../ownCatalog';

const STORE: any = new Store();
const PAGES: number = 20;
const METHOD: string = 'POST';
const GRAPH_QL_URL: string = 'https://graphql.anilist.co';
const HEADERS: Object = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
};
const RECOMMEND_DATA: string = `
        recommendations(sort:RATING_DESC) {
          nodes {
            id
            rating
            mediaRecommendation {
              id
              idMal
              type
              title {
                  romaji
                  english
                  native
                  userPreferred
              }
              format
              status
              description
              startDate {
                  year
                  month
                  day
              }
              endDate {
                  year
                  month
                  day
              }
              season
              seasonYear
              episodes
              duration
              coverImage {
                  large
                  extraLarge
                  color
              }
              bannerImage
              genres
              synonyms
              averageScore
              meanScore
              popularity
              favourites
              isAdult
              nextAiringEpisode {
                  id
                  timeUntilAiring
                  episode
                  airingAt
              }
              mediaListEntry {
                  id
                  mediaId
                  status
                  score(format:POINT_10)
                  progress
              }
              siteUrl
              trailer {
                  id
                  site
                  thumbnail
              }
            }
          }
        }`
const MEDIA_DATA: string = `
        id
        idMal
        type
        title {
            romaji
            english
            native
            userPreferred
        }
        format
        status
        description
        startDate {
            year
            month
            day
        }
        endDate {
            year
            month
            day
        }
        season
        seasonYear
        episodes
        duration
        coverImage {
            large
            extraLarge
            color
        }
        bannerImage
        genres
        synonyms
        averageScore
        meanScore
        popularity
        favourites
        isAdult
        nextAiringEpisode {
            id
            timeUntilAiring
            episode
            airingAt
        }
        airingSchedule {
          edges {
            node {
              episode
            }
          }
        }
        mediaListEntry {
            id
            mediaId
            status
            score(format:POINT_10)
            progress
        }
        siteUrl
        trailer {
            id
            site
            thumbnail
        }
        relations {
          edges {
            id
            relationType(version: 2)
            node {
              id
              idMal
              type
              title {
                  romaji
                  english
                  native
                  userPreferred
              }
              format
              status
              description
              startDate {
                  year
                  month
                  day
              }
              endDate {
                  year
                  month
                  day
              }
              season
              seasonYear
              episodes
              duration
              coverImage {
                  large
                  extraLarge
                  color
              }
              bannerImage
              genres
              synonyms
              averageScore
              meanScore
              popularity
              favourites
              isAdult
              nextAiringEpisode {
                  id
                  timeUntilAiring
                  episode
              }
              airingSchedule {
                edges {
                  node {
                    episode
                  }
                }
              }
              mediaListEntry {
                  id
                  mediaId
                  status
                  score(format:POINT_10)
                  progress
              }
              siteUrl
              trailer {
                  id
                  site
                  thumbnail
              }
            }
          }
        }
        ${RECOMMEND_DATA}
    `;

/**
 * MEDIA_DATA without relations and recommendations (the heavy part):
 * enough for cards and the anime page, which fetches the rest on open.
 * Used by the weekly schedule (5x smaller, much faster).
 */
export const LIGHT_MEDIA_DATA = MEDIA_DATA.slice(
  0,
  MEDIA_DATA.indexOf('relations {'),
);

const filterAdultMedia = (media?: Media) =>
  media && !media.isAdult;

/**
 * Gets the anilist viewer (user) id
 *
 * @returns viewer id
 */
// akuse accounts keep the list in Supabase: their list entries go where
// AniList would put them, and no AniList token is sent
const withListEntries = (value: any): any => {
  if (Array.isArray(value)) value.forEach(withListEntries);
  else if (value && typeof value === 'object') {
    if ('mediaListEntry' in value && typeof value.id === 'number')
      value.mediaListEntry = listEntry(value.id);
    Object.values(value).forEach(withListEntries);
  }
  return value;
};

// AniList allows about 30 requests a minute and waits up to a minute once
// that is passed: the same query within 10 minutes reuses its answer
const CACHE_TTL = 10 * 60 * 1000;
const responseCache = new Map<string, { at: number; data: Promise<any> }>();

const cachedRequest = (headers: any, options: any): Promise<any> => {
  if (/^\s*mutation/.test(JSON.parse(options).query))
    return makeRequest(METHOD, GRAPH_QL_URL, headers, options);
  const key = `${headers.Authorization ?? ''}\n${options}`;
  const hit = responseCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.data;
  const data = makeRequest(METHOD, GRAPH_QL_URL, headers, options);
  responseCache.set(key, { at: Date.now(), data });
  data.catch(() => responseCache.delete(key));
  return data;
};

const anilistRequest = async (headers: any, options: any) => {
  if (!isAkuseAccount()) return cachedRequest(headers, options);
  const { Authorization, ...publicHeaders } = headers;
  await loadList().catch(() => {});
  return withListEntries(await cachedRequest(publicHeaders, options));
};

/** list entries of an akuse account, with AniList's media data */
const akuseListEntries = async (statuses: MediaListStatus[]) => {
  const rows = await listRows(statuses);
  const media = new Map<number, Media>();
  const ids = rows.map((row) => row.media_id);
  const anilistIds = ids.filter((id) => !isOwnAnime(id));
  // the rest of the list still shows if our own animes can't be read
  const own = getOwnAnimes(ids.filter(isOwnAnime)).catch((error) => {
    console.log(error);
    return [];
  });
  for (let i = 0; i < anilistIds.length; i += 50) {
    const query = `
          query($ids: [Int]) {
              Page(page: 1, perPage: 50) {
                  media(id_in: $ids, type: ANIME) {
                      ${MEDIA_DATA}
                  }
              }
          }
      `;
    const respData = await anilistRequest(
      HEADERS,
      getOptions(query, { ids: anilistIds.slice(i, i + 50) }),
    );
    respData.data.Page.media.forEach((item: Media) => media.set(item.id!, item));
  }
  (await own).forEach((item) => media.set(item.id!, item));
  return rows
    .filter((row) => media.has(row.media_id))
    .map((row) => ({
      id: row.media_id,
      mediaId: row.media_id,
      progress: row.progress,
      media: media.get(row.media_id)!,
    }));
};

export const getViewerId = async (): Promise<number> => {
  if (isAkuseAccount()) {
    await loadList();
    return 1;
  }

  var query = `
          query {
              Viewer {
                  id
              }
          }
      `;

  var headers = {
    Authorization: 'Bearer ' + STORE.get('access_token'),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);

  return respData.data.Viewer.id;
};

/**
 * Gets the viewer (user) info
 *
 * @param {*} viewerId
 * @returns object with viewer info
 */
export const getViewerInfo = async (viewerId: number | null) => {
  if (isAkuseAccount()) return viewerInfo();

  var query = `
          query($userId : Int) {
              User(id: $userId, sort: ID) {
                  id
                  name
                  avatar {
                      medium
                  }
                  options {
                    displayAdultContent
                  }
              }
          }
      `;

  var headers = {
    Authorization: 'Bearer ' + STORE.get('access_token'),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  var variables = {
    userId: viewerId,
  };

  const options = getOptions(query, variables);
  const respData = await anilistRequest(headers, options);

  return respData.data.User;
};

/**
 * Gets viewer lists (current, completed...)
 *
 * @param {*} viewerId
 * @param {*} statuses
 * @returns object with anime entries
 */
export const getViewerLists = async (
  viewerId: number,
  ...statuses: MediaListStatus[]
): Promise<CurrentListAnime> => {
  if (isAkuseAccount()) return akuseListEntries(statuses) as any;

  var query = `
          query($userId : Int, $statuses: [MediaListStatus]) {
              MediaListCollection(userId : $userId, type: ANIME, status_in: $statuses, sort: UPDATED_TIME_DESC) {
                  lists {
                      isCustomList
                      name
                      status
                      entries {
                          id
                          mediaId
                          progress
                          media {
                              ${MEDIA_DATA}
                          }
                      }
                  }
              }
          }
      `;

  var headers = {
    Authorization: 'Bearer ' + STORE.get('access_token'),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  var variables = {
    userId: viewerId,
    statuses: statuses
  };

  const options = getOptions(query, variables);

  const respData = await anilistRequest(headers, options);

  const lists = respData.data.MediaListCollection.lists.length === 0
  ? []
  : (respData.data.MediaListCollection.lists as Array<any>);

  return lists.map(value => value.entries).flat();
};

/**
 * Gets a viewer list (current, completed...)
 *
 * @param {*} viewerId
 * @param {*} status
 * @returns object with anime entries
 */
export const getViewerList = async (
  viewerId: number,
  status: MediaListStatus,
): Promise<CurrentListAnime> => {
  if (isAkuseAccount()) return akuseListEntries([status]) as any;

  var query = `
          query($userId : Int) {
              MediaListCollection(userId : $userId, type: ANIME, status : ${status}, sort: UPDATED_TIME_DESC) {
                  lists {
                      isCustomList
                      name
                      entries {
                          id
                          mediaId
                          progress
                          media {
                              ${MEDIA_DATA}
                          }
                      }
                  }
              }
          }
      `;

  var headers = {
    Authorization: 'Bearer ' + STORE.get('access_token'),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  var variables = {
    userId: viewerId,
  };

  const options = getOptions(query, variables);

  const respData = await anilistRequest(headers, options);

  return respData.data.MediaListCollection.lists.length === 0
    ? []
    : respData.data.MediaListCollection.lists[0].entries;
};

// NOT WORKING
export const getFollowingUsers = async (viewerId: any) => {
  var query = `
          query($userId : Int) {
              User(id: $userId, sort: ID) {
                  id
                  name
                  avatar {
                      large
                  }
              }
          }
      `;

  var headers = {
    Authorization: 'Bearer ' + STORE.get('access_token'),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  var variables = {
    userId: viewerId,
  };

  const options = getOptions(query, variables);
  const respData = await anilistRequest(headers, options);
};

const sanitizeString = (input: string) => JSON.stringify(input).slice(1, -1).replace(/[{};`\\"'\!]/g, '');

/**
 * Gets a list of anime from a list of titles.
 *
 * @param titles
 * @returns anime list
 */
export const getAnimesFromTitles = async (titles: string[]) => {
  let query_variables: string[] = [];
  let variables: { [key: string]: string } = {};
  let search_text: string[] = [];

  const results: ListAnimeData[] = [];
  const headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
  };

  for (let index = 0; index < titles.length; index++) {
      const value = titles[index];
      const id: string = `anime${query_variables.length}`;

      query_variables.push(`$${id}: String`);
      search_text.push(`    ${id}: Media(search: $${id}, type: ANIME) { ${MEDIA_DATA} }`);
      variables[id] = sanitizeString(value).replaceAll('Part', '');

      if (query_variables.length > 2 || index === titles.length - 1) {
          const query = `
              query(${query_variables.join(", ")}) {
              ${search_text.join("\n")}
              }
          `;
          try {
            const options = getOptions(query, variables);
            const respData = await anilistRequest(headers, options);

            for (let i = 0; i < query_variables.length; i++) {
                const id = `anime${i}`;
                results.push({
                    id: null,
                    mediaId: null,
                    progress: null,
                    media: respData.data[id],
                });
            }
          } catch (error) {
            console.log('Batch search error:', error);
          }

          query_variables = [];
          variables = {};
          search_text = [];
      }
  }

  return results;
};


/**
 * Gets the info from an anime
 *
 * @param {*} animeId
 * @returns object with anime info
 */
export const getAnimeInfo = async (animeId: any): Promise<Media> => {
  if (isOwnAnime(animeId)) {
    const [own] = await getOwnAnimes([animeId]);
    if (!own) throw new Error(`anime ${animeId} not found`);
    return own;
  }

  var query = `
          query($id: Int) {
              Media(id: $id, type: ANIME) {
                  ${MEDIA_DATA}
              }
          }
      `;

      var headers: {[key: string]: string} = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };

      if (STORE.has('access_token'))
        headers.Authorization = 'Bearer ' + STORE.get('access_token');

      var variables = {
        id: animeId,
      };

      const options = getOptions(query, variables);
      const respData = await anilistRequest(headers, options);

  return respData.data.Media as Media;
};

/**
 * get aired anime
 *
 * @param viewerId
 * @param airingAt
 * @returns a list of aired anime
 */

export const getAiredAnime = async (
  viewerId: number | null,
  amount: number = PAGES,
  timeOffset: number = 43200,
  airingAt: number = Date.now() / 1000,
  page: number = 1,
  mediaFields: string = MEDIA_DATA,
) => {
  airingAt = Math.floor(airingAt);
  const airingAfter = Math.floor(airingAt - timeOffset);

  const query = `
  query {
    Page(page: ${page}, perPage: ${amount}) {
      pageInfo {
        hasNextPage
      },
      airingSchedules(airingAt_greater: ${airingAfter}, airingAt_lesser: ${airingAt}) {
        episode,
        timeUntilAiring,
        airingAt,
        media {
          ${mediaFields}
        }
      }
    }
  }`;

  if (viewerId) {
    var headers: any = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  } else {
    var headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);
  const pageData = respData.data.Page as AiringPage;

  // the answer is cached: copy it instead of changing it
  const airingSchedules = [...pageData.airingSchedules].reverse();

  const adultContent = STORE.get('adult_content') as boolean;
  return {
    ...pageData,
    airingSchedules: adultContent
      ? airingSchedules
      : airingSchedules.filter((value) => filterAdultMedia(value.media)),
  };
};

/**
 * gets airing schedule
 *
 * @param viewerId
 * @returns
 */

export const getAiringSchedule = async (
  viewerId: number | null,
  airingAt: number = Math.floor(Date.now() / 1000)
) => {
  const query = `
  query {
    Page(page: 1, perPage: ${PAGES}) {
      pageInfo {
        hasNextPage
      },
      airingSchedules(airingAt_greater: ${airingAt}) {
        episode,
        timeUntilAiring,
        airingAt,
        media {
          ${MEDIA_DATA}
        }
      }
    }
  }`;

  if (viewerId) {
    var headers: any = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  } else {
    var headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);
  const pageData = respData.data.Page as AiringPage;

  const adultContent = STORE.get('adult_content') as boolean;
  if (!adultContent)
    pageData.airingSchedules = pageData.airingSchedules.filter((value) => filterAdultMedia(value.media));

  return pageData.airingSchedules as AiringSchedule[];
};

/**
 * Gets the current trending animes on anilist
 * pass viewerId to make an authenticated request
 *
 * @param {*} viewerId
 * @returns object with trending animes
 */
export const getTrendingAnime = async (
  viewerId: number | null,
): Promise<TrendingAnime> => {
  var query = `
      {
          Page(page: 1, perPage: ${PAGES}) {
              pageInfo {
                  total
                  currentPage
                  hasNextPage
              }
              media(sort: TRENDING_DESC, type: ANIME) {
                  ${MEDIA_DATA}
              }
          }
      }
      `;

  if (viewerId) {
    var headers: any = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  } else {
    var headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);
  return respData.data.Page;
};

/**
 * Gets the current most popular animes on anilist
 * pass viewerId to make an authenticated request
 *
 * @param {*} viewerId
 * @returns object with most popular animes
 */
export const getMostPopularAnime = async (
  viewerId: number | null,
): Promise<MostPopularAnime> => {
  var query = `
      {
          Page(page: 1, perPage: ${PAGES}) {
              pageInfo {
                  total
                  currentPage
                  hasNextPage
              }
              media(sort: POPULARITY_DESC, type: ANIME) {
                  ${MEDIA_DATA}
              }
          }
      }
      `;

  if (viewerId) {
    var headers: any = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  } else {
    var headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);

  return respData.data.Page;
};

/**
 * Gets the next anime releases
 *
 * @returns object with next anime releases
 */
export const getNextReleases = async (viewerId: number | null) => {
  var query = `
      {
          Page(page: 1, perPage: ${PAGES}) {
              pageInfo {
                  total
                  currentPage
                  hasNextPage
              }
              media(status: NOT_YET_RELEASED, sort: POPULARITY_DESC, type: ANIME) {
                  ${MEDIA_DATA}
              }
          }
      }
      `;

  if (viewerId) {
    var headers: any = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  } else {
    var headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);

  return respData.data.Page;
};

/**
 * Gets searched anime with filters
 *
 * @param {*} args
 * @returns object with the searched filtered anime
 */
export const searchFilteredAnime = async (
  args: string,
  viewerId: number | null,
  page: number = 1
): Promise<AnimeData> => {
  var query = `
      {
          Page(page: ${page}, perPage: 50) {
              pageInfo {
                  total
                  currentPage
                  hasNextPage
              }
              media(${args}) {
                  ${MEDIA_DATA}
              }
          }
      }
      `;

  if (viewerId) {
    var headers: any = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  } else {
    var headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);

  return respData.data.Page;
};

/**
 * Gets the next anime releases
 *
 * @returns object with next anime releases
 */
export const releasingAnimes = async () => {
  var query = `
      {
          Page(page: 1, perPage: ${PAGES}) {
              pageInfo {
                  total
                  currentPage
                  hasNextPage
              }
              media(status: RELEASING, sort: POPULARITY_DESC, type: ANIME) {
                  ${MEDIA_DATA}
              }
          }
      }
      `;

  const options = getOptions(query);
  const respData = await anilistRequest(HEADERS, options);

  return respData.data.Page;
};

/**
 * Gets the current trending animes filtered by a genre
 * pass viewerId to make an authenticated request
 *
 * @param {*} genre
 * @param {*} viewerId
 * @returns object with animes entries filtered by genre
 */
export const getAnimesByGenre = async (genre: any, viewerId: number | null) => {
  var query = `
      {
          Page(page: 1, perPage: ${PAGES}) {
              pageInfo {
                  total
                  currentPage
                  hasNextPage
              }
              media(genre: "${genre}", sort: TRENDING_DESC, type: ANIME) {
                  ${MEDIA_DATA}
              }
          }
      }
      `;

  if (viewerId) {
    var headers: any = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  } else {
    var headers: any = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
  }

  const options = getOptions(query);
  const respData = await anilistRequest(headers, options);

  return respData.data.Page;
};

/**
 * Gets anime entries from a search query
 *
 * @param {*} input
 * @returns object with searched animes
 */
export const getSearchedAnimes = async (input: any) => {
  var query = `
      {
          Page(page: 1, perPage: ${PAGES}) {
              pageInfo {
                  total
                  currentPage
                  lastPage
                  hasNextPage
                  perPage
              }
              media(search: "${input}", type: ANIME, sort: SEARCH_MATCH) {
                  ${MEDIA_DATA}
              }
          }
      }
      `;

  const options = getOptions(query);
  const respData = await anilistRequest(HEADERS, options);

  return respData.data.Page.media;
};

/* MUTATIONS */

/**
 * Updates a media entry list
 *
 * @param mediaId
 * @param status
 * @param scoreRaw
 * @param progress
 * @returns media list entry id
 */
export const updateAnimeFromList = async (
  mediaId: any,
  status?: any,
  scoreRaw?: any,
  progress?: any,
): Promise<number | null> => {
  if (isAkuseAccount())
    return saveEntry(Number(mediaId), { status, score: scoreRaw, progress });

  try {
    var query = `
          mutation($mediaId: Int${progress ? ', $progress: Int' : ''}${scoreRaw ? ', $scoreRaw: Int' : ''}${status ? ', $status: MediaListStatus' : ''}) {
              SaveMediaListEntry(mediaId: $mediaId${progress ? ', progress: $progress' : ''}${scoreRaw ? ', scoreRaw: $scoreRaw' : ''}${status ? ', status: $status' : ''}) {
                  id
              }
          }
      `;

    var headers = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    var variables: any = {
      mediaId: mediaId,
    };

    if (status !== undefined) variables.status = status;
    if (scoreRaw !== undefined) variables.scoreRaw = scoreRaw;
    if (progress !== undefined) variables.progress = progress;

    const options = getOptions(query, variables);
    const respData = await anilistRequest(headers, options);

    console.log(
      `Anime list updated (status: ${status},score: ${scoreRaw},progress: ${progress}) for list ${mediaId}`,
    );

    return respData.data.SaveMediaListEntry.id;
  } catch (error) {
    console.log(error);
    return null;
  }
};

export const deleteAnimeFromList = async (id: any): Promise<boolean> => {
  if (isAkuseAccount()) return deleteEntry(Number(id));

  try {
    var query = `
          mutation($id: Int){
              DeleteMediaListEntry(id: $id){
                  deleted
              }
          }
      `;

    console.log('delte: ', id);

    var headers = {
      Authorization: 'Bearer ' + STORE.get('access_token'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };

    var variables = {
      id: id,
    };

    const options = getOptions(query, variables);
    const respData = await anilistRequest(headers, options);

    return respData
  } catch (error) {
    console.log(error);
    return false;
  }
};

/**
 * Updates the progress of an anime on list
 *
 * @param {*} mediaId
 * @param {*} progress
 */
export const updateAnimeProgress = async (
  mediaId: number,
  progress: number,
) => {
  if (isAkuseAccount()) {
    await saveEntry(mediaId, { progress });
    return;
  }

  var query = `
          mutation($mediaId: Int, $progress: Int) {
              SaveMediaListEntry(mediaId: $mediaId, progress: $progress) {
                  id
                  progress
              }
          }
      `;

  var headers = {
    Authorization: 'Bearer ' + STORE.get('access_token'),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  var variables = {
    mediaId: mediaId,
    progress: progress,
  };

  const options = getOptions(query, variables);
  await anilistRequest(headers, options);

  console.log(`Progress updated (${progress}) for anime ${mediaId}`);
};
