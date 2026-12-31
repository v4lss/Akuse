// Finds the animes AnimeAV1 has and AniList does not, and writes
// supabase/anime.sql: paste it in Supabase (SQL Editor > New query > Run).
// It needs no key. Run it again whenever you want to add new ones; animes
// that AniList added meanwhile are taken out of the app's search.
//
// usage: npm run catalog
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { readPageData } from '../src/modules/providers/devalue';

const ROOT = join(__dirname, '..');
const CACHE = join(ROOT, 'node_modules', '.cache', 'animeav1.json');
const OUT = join(ROOT, 'supabase', 'anime.sql');
const SITE = 'https://animeav1.com';
const FIRST_ID = 1_000_000_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const request = async (url: string, init?: RequestInit): Promise<any> => {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(30000),
      });
      if (response.status === 429) {
        await sleep((Number(response.headers.get('retry-after')) || 60) * 1000);
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${url}`);
      return await response.json();
    } catch (error) {
      if (attempt >= 4) throw error;
      await sleep(attempt * 2000);
    }
  }
};

/* AnimeAV1 */

const page = async (path: string) =>
  readPageData(await request(`${SITE}${path}`));

/** runs `task` over the items, three at a time to go easy on the site */
export const each = async <T>(items: T[], task: (item: T) => Promise<void>) => {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all([worker(), worker(), worker()]);
};

const listSlugs = async (): Promise<string[]> => {
  // the site shows 1000 animes per search at most: go letter by letter
  const slugs = new Set<string>();
  await each([...'0ABCDEFGHIJKLMNOPQRSTUVWXYZ'], async (letter) => {
    for (let number = 1, pages = 1; number <= pages; number++) {
      const data = await page(
        `/catalogo/__data.json?letter=${letter}&page=${number}`,
      );
      pages = data.pagination?.totalPages ?? 0;
      if (pages >= 50) console.warn(`letter ${letter}: list cut at 1000`);
      for (const { slug } of data.results ?? []) slugs.add(slug);
    }
  });
  return [...slugs];
};

export interface AV1Media {
  id: number;
  title: string;
  slug: string;
  aka?: Record<string, string> | null;
  synopsis?: string | null;
  categoryId: number;
  genres?: { malId?: number }[];
  status: number;
  runtime?: number | null;
  startDate?: string | null;
  mature?: boolean;
  malId?: number | null;
  episodes: number;
}

const FINISHED = 0;

const loadMedia = async (slugs: string[]): Promise<AV1Media[]> => {
  const cache: Record<string, AV1Media> = existsSync(CACHE)
    ? JSON.parse(readFileSync(CACHE, 'utf8'))
    : {};
  mkdirSync(dirname(CACHE), { recursive: true });
  const save = () => writeFileSync(CACHE, JSON.stringify(cache));

  // finished animes do not change: only read them once
  const pending = slugs.filter((slug) => cache[slug]?.status !== FINISHED);
  let done = 0;
  let failed = 0;
  await each(pending, async (slug) => {
    try {
      const { media } = await page(`/media/${slug}/__data.json`);
      const { relations, episodes, ...rest } = media;
      cache[slug] = { ...rest, episodes: episodes?.length ?? 0 };
    } catch (error) {
      failed += 1;
      console.warn(String(error));
    }
    if (++done % 200 === 0) {
      save();
      console.log(`AnimeAV1: ${done} / ${pending.length}`);
    }
  });
  save();
  if (failed) console.warn(`${failed} animes not read: run it again later`);
  return slugs.map((slug) => cache[slug]).filter(Boolean);
};

/* AniList */

export const anilist = async (query: string, variables: object) => {
  await sleep(2100); // 30 requests a minute
  const { data, errors } = await request('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  // never take an error for "AniList does not have it"
  if (errors?.length) throw new Error(errors[0].message);
  return data;
};

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

export const normalize = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const titlesOf = (media: AV1Media) =>
  [media.title, ...Object.values(media.aka ?? {})].filter(Boolean);

interface AniListMedia {
  id: number;
  startDate?: { year?: number | null };
  title: { romaji?: string; english?: string; native?: string };
  synonyms?: string[];
}

/** same title (in any language) and, when both have it, about the same year */
export const isSameAnime = (media: AV1Media, other: AniListMedia) => {
  const year = Number(media.startDate?.slice(0, 4));
  const otherYear = other.startDate?.year;
  if (year && otherYear && Math.abs(year - otherYear) > 1) return false;
  // titles in Japanese only have nothing left once normalized
  const key = (title: string) => normalize(title) || title.trim();
  const titles = new Set(titlesOf(media).map(key));
  return [
    other.title.romaji,
    other.title.english,
    other.title.native,
    ...(other.synonyms ?? []),
  ].some((title) => title && titles.has(key(title)));
};

/** AniList id of each anime that it has */
const matchAniList = async (all: AV1Media[]) => {
  const matches = new Map<number, number>();

  for (const batch of chunks(all.filter((media) => media.malId), 50)) {
    const data = await anilist(
      `query ($ids: [Int]) { Page(perPage: 50) {
        media(idMal_in: $ids, type: ANIME) { id idMal }
      } }`,
      { ids: batch.map((media) => Number(media.malId)) },
    );
    const byMal = new Map<number, number>(
      data.Page.media.map((media: any) => [media.idMal, media.id]),
    );
    for (const media of batch) {
      const id = byMal.get(Number(media.malId));
      if (id) matches.set(media.id, id);
    }
  }

  const rest = all.filter((media) => !matches.has(media.id));
  console.log(`AniList: ${rest.length} not found by id, trying by title`);
  for (const batch of chunks(rest, 5)) {
    const searches = batch.flatMap((media, index) =>
      titlesOf(media)
        .slice(0, 3)
        .map((title, number) => ({ name: `s${index}_${number}`, title })),
    );
    const data = await anilist(
      `query (${searches.map(({ name }) => `$${name}: String`).join(', ')}) {
        ${searches
          .map(
            ({ name }) => `${name}: Page(perPage: 10) {
              media(search: $${name}, type: ANIME) {
                id startDate { year } title { romaji english native } synonyms
              }
            }`,
          )
          .join('\n')}
      }`,
      Object.fromEntries(searches.map(({ name, title }) => [name, title])),
    );
    batch.forEach((media, index) => {
      const same = Object.entries<any>(data)
        .filter(([name]) => name.startsWith(`s${index}_`))
        .flatMap(([, result]) => result.media)
        .find((other: AniListMedia) => isSameAnime(media, other));
      if (same) matches.set(media.id, same.id);
    });
  }
  return matches;
};

/* SQL */

const FORMATS: Record<number, string> = {
  1: 'TV',
  2: 'MOVIE',
  3: 'OVA',
  4: 'SPECIAL',
  5: 'ONA',
};

// MyAnimeList genre id -> AniList genre
const GENRES: Record<number, string> = {
  1: 'Action',
  2: 'Adventure',
  4: 'Comedy',
  7: 'Mystery',
  8: 'Drama',
  9: 'Ecchi',
  10: 'Fantasy',
  14: 'Horror',
  18: 'Mecha',
  19: 'Music',
  22: 'Romance',
  24: 'Sci-Fi',
  30: 'Sports',
  36: 'Slice of Life',
  37: 'Supernatural',
  40: 'Psychological',
  41: 'Thriller',
  66: 'Mahou Shoujo',
};

const SEASONS = ['WINTER', 'SPRING', 'SUMMER', 'FALL'];

export const toRow = (media: AV1Media) => {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(media.startDate ?? '')
    ? media.startDate!
    : null;
  return {
    id: FIRST_ID + Number(media.id),
    title: media.title,
    english: media.aka?.['en-us'] || null,
    native: media.aka?.['ja-jp'] || null,
    search: titlesOf(media).map(normalize).filter(Boolean).join(' '),
    description: media.synopsis?.trim() || null,
    cover: `https://cdn.animeav1.com/covers/${Number(media.id)}.jpg`,
    format: FORMATS[media.categoryId] ?? null,
    status:
      media.status === FINISHED
        ? 'FINISHED'
        : media.episodes
          ? 'RELEASING'
          : 'NOT_YET_RELEASED',
    start_date: start,
    season: start && SEASONS[Math.floor((Number(start.slice(5, 7)) - 1) / 3)],
    episodes: media.episodes,
    duration: media.runtime || null,
    genres: (media.genres ?? [])
      .map((genre) => GENRES[genre.malId ?? 0])
      .filter(Boolean),
    is_adult: !!media.mature,
    id_mal: Number(media.malId) || null,
  };
};

/** text from the site goes into SQL run as admin: always through here */
export const quote = (text: string) =>
  `'${text.replace(/\0|\\u0000/g, '').replace(/'/g, "''")}'`;

export const toSql = (
  rows: ReturnType<typeof toRow>[],
  matches: Map<number, number>,
) => {
  const types: Record<keyof ReturnType<typeof toRow>, string> = {
    id: 'integer',
    title: 'text',
    english: 'text',
    native: 'text',
    search: 'text',
    description: 'text',
    cover: 'text',
    format: 'text',
    status: 'text',
    start_date: 'date',
    season: 'text',
    episodes: 'integer',
    duration: 'integer',
    genres: 'text[]',
    is_adult: 'boolean',
    id_mal: 'integer',
  };
  const columns = Object.keys(types);
  const pairs = [...matches];
  return `-- made by scripts/animeav1-catalog.ts (${rows.length} animes): run it in the SQL Editor of Supabase
begin;
insert into public.anime (${columns.join(', ')})
select ${columns.join(', ')} from jsonb_to_recordset(${quote(JSON.stringify(rows))}::jsonb)
  as row(${Object.entries(types).map((column) => column.join(' ')).join(', ')})
on conflict (id) do update set
  ${columns.slice(1).map((column) => `${column} = excluded.${column}`).join(', ')}, anilist_id = null;
-- AniList has these now
update public.anime set anilist_id = pair.anilist_id
from unnest('{${pairs.map(([id]) => FIRST_ID + Number(id))}}'::integer[], '{${pairs.map(([, id]) => Number(id))}}'::integer[])
  as pair(id, anilist_id)
where anime.id = pair.id;
commit;
`;
};

const main = async () => {
  const slugs = await listSlugs();
  console.log(`AnimeAV1: ${slugs.length} animes`);
  const all = await loadMedia(slugs);
  const matches = await matchAniList(all);
  // without episodes there is nothing to watch yet
  const rows = all
    .filter((media) => !matches.has(media.id) && media.episodes > 0)
    .map(toRow);
  writeFileSync(OUT, toSql(rows, matches));
  console.log(`${rows.length} animes are not on AniList -> ${OUT}`);
};

if (require.main === module)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
