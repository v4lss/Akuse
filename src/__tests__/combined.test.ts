/** @jest-environment node */
import axios from 'axios';

import AnimeJLAPI from '../modules/providers/animejl';
import { combine, type Site } from '../modules/providers/combined';
import { GOOD, type EpisodeSource } from '../modules/providers/servers';
import TioAnimeAPI from '../modules/providers/tioanime';
import type { Media } from '../types/anilistGraphQLTypes';

jest.mock('electron-store', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('axios');
jest.mock('../tauri/http', () => ({ browserFetch: jest.fn(), proxify: (url: string) => url, refererOf: () => undefined }));

const get = axios.get as jest.Mock;
/** answers each address with the page whose key it contains */
const pages = (answers: Record<string, string>) =>
  get.mockImplementation(async (url: string) => {
    const key = Object.keys(answers).find((part) => url.includes(part));
    if (!key) throw new Error(`404 ${url}`);
    return { data: answers[key] };
  });

const video = (name: string, height: number, margin: number): EpisodeSource => ({
  sources: [{ url: name, height }] as EpisodeSource['sources'],
  margin,
  more: async () => [],
});

const site = (key: string, episode: Site['episode'], match: any = null): Site => ({
  key,
  name: key.toUpperCase(),
  search: async () => [],
  match: async () => {
    if (match instanceof Error) throw match;
    return match;
  },
  episode,
});

const wanted = { titles: ['Serie'], index: 0, year: 2020, isMovie: false, media: {} as Media };

test('joins the ids of every site that has the anime', async () => {
  const both = combine([
    site('a', jest.fn(), new Error('down')),
    site('b', jest.fn(), { id: 'serie', title: 'Serie' }),
    site('c', jest.fn(), { id: 'serie-c' }),
  ]);
  expect(await both.match(wanted)).toEqual({ id: 'b:serie|c:serie-c', title: 'Serie', partial: true });
  // "source down" is only shown when no site answers
  await expect(combine([site('a', jest.fn(), new Error('down'))]).match(wanted)).rejects.toThrow('down');
});

test('a slow site does not hold the others', async () => {
  jest.useFakeTimers();
  const slow = { ...site('s', jest.fn()), match: () => new Promise(() => undefined) };
  const none = site('n', jest.fn());
  const has = site('a', jest.fn(), { id: 'serie' });
  const after = async (sites: Site[], time: number) => {
    let result: unknown = 'waiting';
    combine(sites).match(wanted).then((match) => (result = match), (error) => (result = error.message));
    await jest.advanceTimersByTimeAsync(time);
    return result;
  };

  expect(await after([slow, has], 3900)).toBe('waiting');
  expect(await after([slow, has], 4100)).toEqual({ id: 'a:serie', partial: true });
  expect(await after([slow, none], 7900)).toBe('waiting');
  expect(await after([slow, none], 8100)).toBeNull();
  expect(await after([slow], 8100)).toBe('The site is too slow');
  jest.useRealTimers();
});

test('asks the next site only when the first has no good server', async () => {
  const good = jest.fn(async () => video('a', 720, GOOD));
  const second = jest.fn(async () => video('b', 1080, GOOD));
  const none = jest.fn(async () => null);

  const first = await combine([site('a', good), site('b', second)]).episode('a:x|b:y', 1);
  expect(first?.sources[0].url).toBe('a');
  expect(second).not.toHaveBeenCalled();
  // the player's quality list also brings the sites not asked yet
  expect((await first!.more()).map(({ url }) => url)).toEqual(['b']);

  const fallback = await combine([site('a', none), site('b', second)]).episode('a:x|b:y', 1);
  expect(fallback?.sources[0].url).toBe('b');
  // older versions remember only the id in the first site
  await combine([site('a', good), site('b', second)]).episode('old-slug', 3);
  expect(good).toHaveBeenLastCalledWith('old-slug', 3, undefined);
});

test('Anime-JL: only the Latin dub, and movies apart from their series', async () => {
  const card = (slug: string, type: string, title: string) =>
    `<article class='Anime alt B'><a href='https://www.anime-jl.net/anime/${slug}'><span class='Type A'>${type}</span><h3 class='Title'>${title}</h3></a></article>`;
  pages({
    'q=Serie': [
      card('1/serie-castellano', 'Anime', 'Serie Castellano'),
      card('2/serie-pelicula', 'Pelicula', 'Serie Español Latino'),
      card('3/serie-latino', 'Anime', 'Serie Español Latino (Sin Censura)'),
      card('4/serie-2-latino', 'Anime', 'Serie Temporada 2 Latino'),
    ].join(''),
  });
  const match = async (title: string, isMovie = false) =>
    (await new AnimeJLAPI().searchMatchInProvider([title], 2020, isMovie))?.id;

  expect(await match('Serie')).toBe('3/serie-latino');
  expect(await match('Serie', true)).toBe('2/serie-pelicula');
  expect(await match('Serie 2nd Season')).toBe('4/serie-2-latino');
  expect(get).toHaveBeenLastCalledWith(expect.stringContaining('q=Serie%20Temporada%202'), expect.anything());
});

test('TioAnime: a remake is not the original with the same title', async () => {
  const card = (slug: string) =>
    `<article class="anime"><a href="/anime/${slug}"><h3 class="title">Serie</h3></a></article>`;
  const page = (year: number) =>
    `<h1 class="title">Serie</h1><div class="meta"><span class="year">${year}</span></div><h3>Otra</h3><div class="meta"><span class="year">2020</span></div>`;
  pages({
    'directorio?q=Serie': card('serie') + card('serie-2020'),
    '/anime/serie-2020': page(2020),
    '/anime/serie': page(2001),
  });
  const match = async (year: number) =>
    (await new TioAnimeAPI().searchMatchInProvider(['Serie'], year))?.id;

  expect(await match(2020)).toBe('serie-2020');
  expect(await match(2001)).toBe('serie');
  expect(await match(2010)).toBeUndefined();
});
