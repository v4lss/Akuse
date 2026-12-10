import axios from 'axios';
import Store from 'electron-store';

import type { Media } from '../types/anilistGraphQLTypes';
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

  const saved = (STORE.get(SAVED_KEY) ?? {}) as Record<string, string>;
  if (saved[media.id]) return Promise.resolve(saved[media.id]);

  const key = `${media.id}-${translate}`;
  if (!cache.has(key)) cache.set(key, fetchSynopsis(media, translate));
  return cache.get(key)!;
};
