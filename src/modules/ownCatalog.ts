import type { ListAnimeData } from '../types/anilistAPITypes';
import type {
  Media,
  MediaFormat,
  MediaSeason,
  MediaStatus,
} from '../types/anilistGraphQLTypes';
import { isAkuseAccount, listEntry, loadList, supabase } from './akuseAccount';

/**
 * Animes AniList does not have, from akuse's own table (supabase/schema.sql,
 * filled with `npm run catalog`). They have the shape of AniList's, with ids
 * from OWN_IDS on, so lists, history and the player work the same.
 */

const OWN_IDS = 1_000_000_000;

export const isOwnAnime = (id?: number | null) => !!id && id >= OWN_IDS;

export interface OwnAnimeRow {
  id: number;
  title: string;
  english: string | null;
  native: string | null;
  description: string | null;
  cover: string | null;
  banner: string | null;
  format: string | null;
  status: string | null;
  start_date: string | null;
  season: string | null;
  episodes: number;
  duration: number | null;
  genres: string[];
  is_adult: boolean;
  id_mal: number | null;
}

const COLUMNS =
  'id,title,english,native,description,cover,banner,format,status,start_date,season,episodes,duration,genres,is_adult,id_mal';

export const toMedia = (row: OwnAnimeRow): Media => {
  const [year, month, day] = (row.start_date ?? '').split('-').map(Number);
  return {
    id: row.id,
    type: 'ANIME',
    idMal: row.id_mal ?? undefined,
    title: {
      romaji: row.title,
      english: row.english ?? undefined,
      native: row.native ?? undefined,
      userPreferred: row.title,
    },
    format: (row.format ?? undefined) as MediaFormat | undefined,
    status: (row.status ?? undefined) as MediaStatus | undefined,
    description: row.description ?? undefined,
    startDate: year ? { year, month, day } : undefined,
    season: (row.season ?? undefined) as MediaSeason | undefined,
    seasonYear: year || undefined,
    episodes: row.episodes,
    duration: row.duration ?? undefined,
    coverImage: row.cover
      ? { large: row.cover, extraLarge: row.cover, medium: row.cover }
      : undefined,
    bannerImage: row.banner ?? undefined,
    genres: row.genres,
    synonyms: [],
    isAdult: row.is_adult,
    mediaListEntry: listEntry(row.id) ?? undefined,
    // set, so the anime page does not ask for them
    relations: { edges: [] },
    recommendations: { nodes: [] },
  } as unknown as Media;
};

const readMedia = async (request: PromiseLike<any>): Promise<Media[]> => {
  if (isAkuseAccount()) await loadList().catch(() => {});
  const { data, error } = await request;
  if (error) throw error;
  return (data as OwnAnimeRow[]).map(toMedia);
};

export const getOwnAnimes = (ids: number[]): Promise<Media[]> =>
  ids.length
    ? readMedia(supabase.from('anime').select(COLUMNS).in('id', ids))
    : Promise.resolve([]);

/** letters and numbers only: also keeps wildcards out of the query */
export const searchWords = (title: string): string[] =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** never fails: AniList's results are shown with or without these */
export const searchOwnAnimes = async (filters: {
  title: string;
  genre?: string;
  season?: string;
  year?: string;
  format?: string;
  adult: boolean;
}): Promise<ListAnimeData[]> => {
  const words = searchWords(filters.title);
  if (!words.length) return [];

  let query = supabase.from('anime').select(COLUMNS).is('anilist_id', null);
  for (const word of words) query = query.ilike('search', `%${word}%`);
  if (filters.genre) query = query.contains('genres', [filters.genre]);
  if (filters.season) query = query.eq('season', filters.season);
  if (filters.year)
    query = query
      .gte('start_date', `${filters.year}-01-01`)
      .lte('start_date', `${filters.year}-12-31`);
  if (filters.format) query = query.eq('format', filters.format);
  if (!filters.adult) query = query.eq('is_adult', false);

  try {
    const media = await readMedia(query.order('title').limit(50));
    return media.map((item) => ({
      id: null,
      mediaId: null,
      progress: null,
      media: item,
    }));
  } catch (error) {
    console.log('own catalog search failed: ' + (error as Error).message);
    return [];
  }
};
