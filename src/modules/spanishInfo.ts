import axios from 'axios';
import Store from 'electron-store';

import type { Media } from '../types/anilistGraphQLTypes';
import { browserFetch } from '../tauri/http';
import { tidyText } from './episodesInfo';
import { isOwnAnime } from './ownCatalog';
import AnimeAV1API from './providers/animeav1';
import { getParsedAnimeTitles } from './utils';

/**
 * Spanish synopsis for an AniList anime (AniList only has English):
 *   1. AnimeAV1  – matched exactly through the MyAnimeList id
 *   2. JKAnime   – matched by title, verified with the release year
 *   3. MyMemory  – machine translation of the English description
 *                  (free, ~5000 characters a day: last resort)
 * Results are saved, so each anime is looked up only once.
 */

const STORE = new Store();
const SAVED_KEY = 'synopsis_es';
const JKANIME_URL = 'https://jkanime.net';
const TRANSLATE_CHUNK = 450;

const av1 = new AnimeAV1API();
const cache = new Map<string, Promise<string | null>>();

const decodeEntities = (text: string) =>
  text
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/* 1. AnimeAV1 */
const fromAnimeAV1 = async (media: Media): Promise<string | null> => {
  if (!media.idMal) return null;

  const match = await av1.searchMatchInProvider(
    getParsedAnimeTitles(media).slice(0, 3),
    0,
    media.startDate?.year ?? 0,
    media.idMal,
  );
  if (!match) return null;

  const av1Media = await av1.fetchMedia(match.id);
  // only trust exact MyAnimeList matches
  if (!av1Media || Number(av1Media.malId) !== Number(media.idMal)) return null;

  return String(av1Media.synopsis ?? '').trim() || null;
};

/* 2. JKAnime */
const readJkAnimePage = async (
  slug: string,
  year?: number,
  episodes?: number,
) => {
  const { data: html } = await axios.get(`${JKANIME_URL}/${slug}/`, {
    timeout: 15000,
    responseType: 'text',
  });
  const page = String(html);

  // same anime: the release year must match; without a year on the
  // page, the number of episodes must match instead
  const aired = Number(page.match(/Emitido:\s*<\/span>[^<]*?(\d{4})/)?.[1]);
  const pageEpisodes = Number(page.match(/Episodios:\s*<\/span>\s*(\d+)/)?.[1]);
  if (aired) {
    if (year && Math.abs(aired - year) > 1) return null;
  } else if (!episodes || !pageEpisodes || episodes !== pageEpisodes) {
    return null;
  }

  const synopsis = page.match(/<p class="scroll">([\s\S]*?)<\/p>/)?.[1];
  return synopsis
    ? decodeEntities(synopsis.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).trim() || null
    : null;
};

const fromJkAnime = async (media: Media): Promise<string | null> => {
  const year = media.startDate?.year ?? undefined;
  const episodes = media.episodes ?? undefined;
  const titles = [media.title?.romaji, media.title?.english].filter(
    (title): title is string => !!title,
  );

  // its urls are the romaji title: try them directly first
  for (const title of titles) {
    const synopsis = await readJkAnimePage(slugify(title), year, episodes).catch(() => null);
    if (synopsis) return synopsis;
  }

  // then its search, keeping only results with the same url-title
  for (const title of titles) {
    const { data: html } = await axios
      .get(`${JKANIME_URL}/buscar/${encodeURIComponent(title)}/`, {
        timeout: 15000,
        responseType: 'text',
      })
      .catch(() => ({ data: '' }));
    const target = slugify(title);
    const slugs = [
      ...new Set(
        [...String(html).matchAll(/href="https:\/\/jkanime\.net\/([a-z0-9-]+)\/"/g)].map(
          (match) => match[1],
        ),
      ),
    ].filter((slug) => slug === target || slug.replace(/-tv$/, '') === target);

    for (const slug of slugs) {
      const synopsis = await readJkAnimePage(slug, year, episodes).catch(() => null);
      if (synopsis) return synopsis;
    }
  }
  return null;
};

/* 3. MyMemory (machine translation) */
const splitText = (text: string) => {
  const chunks: string[] = [];
  let current = '';
  for (const sentence of text.match(/[^.!?\n]+[.!?]*\s*|\n/g) ?? [text]) {
    if ((current + sentence).length > TRANSLATE_CHUNK && current) {
      chunks.push(current);
      current = '';
    }
    current += sentence.slice(0, TRANSLATE_CHUNK);
  }
  if (current) chunks.push(current);
  return chunks;
};

const fromTranslation = async (media: Media): Promise<string | null> => {
  const english = decodeEntities(
    (media.description ?? '')
      .replace(/<br\s*\/?>/g, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!english) return null;

  const translated: string[] = [];
  for (const chunk of splitText(english)) {
    if (!chunk.trim()) {
      translated.push(chunk);
      continue;
    }
    const { data } = await axios.get('https://api.mymemory.translated.net/get', {
      params: { q: chunk, langpair: 'en|es' },
      timeout: 15000,
    });
    // daily quota used up, or an error: keep the English description
    if (data?.responseStatus !== 200 || data?.quotaFinished) return null;
    translated.push(
      decodeEntities(String(data.responseData?.translatedText ?? '')) +
        (/\s$/.test(chunk) ? ' ' : ''),
    );
  }
  return translated.join('').trim() || null;
};

const fetchSynopsis = async (
  media: Media,
  translate: boolean,
): Promise<string | null> => {
  const sources = translate
    ? [fromAnimeAV1, fromJkAnime, fromTranslation]
    : [fromAnimeAV1, fromJkAnime];
  for (const source of sources) {
    try {
      const synopsis = await source(media);
      if (synopsis) {
        const saved = (STORE.get(SAVED_KEY) ?? {}) as Record<string, string>;
        saved[media.id!] = synopsis;
        STORE.set(SAVED_KEY, saved);
        return synopsis;
      }
    } catch (error) {
      console.log(error);
    }
  }
  return null;
};

/**
 * @param translate allow machine translation (limited daily quota:
 * only for the anime page, not for lists or the home slideshow)
 */
export const getSpanishSynopsis = (
  media: Media,
  translate: boolean = false,
): Promise<string | null> => {
  if (!media.id) return Promise.resolve(null);
  // already in Spanish
  if (isOwnAnime(media.id)) return Promise.resolve(media.description ?? null);

  const saved = (STORE.get(SAVED_KEY) ?? {}) as Record<string, string>;
  if (saved[media.id]) return Promise.resolve(saved[media.id]);

  const key = `${media.id}-${translate}`;
  if (!cache.has(key)) cache.set(key, fetchSynopsis(media, translate));
  return cache.get(key)!;
};

/* Episode summaries (ani.zip only has English) */

const EPISODES_KEY = 'episode_summaries_es';
const GOOGLE_TRANSLATE_URL = 'https://translate.googleapis.com/translate_a/single';
const SEPARATOR = '\n\n@@@\n\n';
// a GET url stays well under its length limit with this much raw text
const BATCH_CHARS = 1800;

/** translates several texts in one request, kept apart by SEPARATOR */
const translateBatch = async (texts: string[]): Promise<string[] | null> => {
  // from the webview: Google answers the Rust client with 429 (bot check)
  const params = new URLSearchParams({
    client: 'gtx',
    sl: 'en',
    tl: 'es',
    dt: 't',
    q: texts.join(SEPARATOR),
  });
  const response = await browserFetch(`${GOOGLE_TRANSLATE_URL}?${params}`, {
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const joined = (data?.[0] ?? [])
    .map((part: unknown[]) => String(part?.[0] ?? ''))
    .join('');
  const parts = joined.split(/\s*@@@\s*/).map((part: string) => part.trim());
  // separator lost or merged: drop the batch rather than misplace summaries
  return parts.length === texts.length ? parts : null;
};

// requests at the same time: one by one took 8 s for 60 episodes, in
// parallel 0.4 s; capped so long series do not trip Google's rate limit
const PARALLEL_BATCHES = 6;

const translateSummaries = async (
  summaries: [string, string][],
): Promise<Record<string, string>> => {
  const batches: [string, string][][] = [];
  let batch: [string, string][] = [];
  let size = 0;
  for (const [episode, summary] of summaries) {
    const text = summary.slice(0, BATCH_CHARS);
    if (size + text.length > BATCH_CHARS && batch.length) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push([episode, text]);
    size += text.length + SEPARATOR.length;
  }
  if (batch.length) batches.push(batch);

  const result: Record<string, string> = {};
  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const current = batches[next++];
      const translated = await translateBatch(current.map(([, text]) => text)).catch(
        () => null,
      );
      translated?.forEach((text, index) => {
        if (text) result[current[index][0]] = text;
      });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_BATCHES }, worker));
  return result;
};

// translated first and shown right away: the episodes on screen
const FIRST_EPISODES = 40;

/**
 * The same episode list with its summaries in Spanish (machine translated,
 * saved per anime). Episodes that could not be translated keep English.
 * Long series: onPartial gets the first episodes before the rest is done.
 */
// one translation per anime at a time: the page can ask twice
const inFlight = new Map<number, Promise<unknown>>();

export const translateEpisodeSummaries = <
  T extends { summary?: string | null },
>(
  anilistId: number,
  episodes: Record<string, T>,
  onPartial?: (episodes: Record<string, T>) => void,
): Promise<Record<string, T>> => {
  if (!inFlight.has(anilistId)) {
    const running = translateAll(anilistId, episodes, onPartial).finally(() =>
      inFlight.delete(anilistId),
    );
    inFlight.set(anilistId, running);
  }
  return inFlight.get(anilistId) as Promise<Record<string, T>>;
};

const translateAll = async <T extends { summary?: string | null }>(
  anilistId: number,
  episodes: Record<string, T>,
  onPartial?: (episodes: Record<string, T>) => void,
): Promise<Record<string, T>> => {
  const saved = (STORE.get(EPISODES_KEY) ?? {}) as Record<
    string,
    Record<string, string>
  >;
  const done = saved[anilistId] ?? {};
  const missing = Object.entries(episodes)
    .filter(([episode, info]) => info?.summary?.trim() && !done[episode])
    .map(([episode, info]) => [episode, info.summary!.trim()] as [string, string]);

  const merged = () =>
    Object.fromEntries(
      Object.entries(episodes).map(([episode, info]) => [
        episode,
        // saved before the source was cut
        done[episode] ? { ...info, summary: tidyText(done[episode]) } : info,
      ]),
    ) as Record<string, T>;

  const translate = async (part: [string, string][]) => {
    Object.assign(done, await translateSummaries(part));
    const latest = (STORE.get(EPISODES_KEY) ?? {}) as typeof saved;
    latest[anilistId] = done;
    STORE.set(EPISODES_KEY, latest);
  };

  if (missing.length > FIRST_EPISODES) {
    await translate(missing.slice(0, FIRST_EPISODES));
    onPartial?.(merged());
    await translate(missing.slice(FIRST_EPISODES));
  } else if (missing.length) {
    await translate(missing);
  }
  return merged();
};
