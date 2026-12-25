import axios from 'axios';
import LatinoHentaiAPI from '../modules/providers/latinohentai';

jest.mock('axios');
jest.mock('electron-store', () => class {
  get() {}
  set() {}
});
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('../tauri/http', () => ({
  browserFetch: jest.fn().mockRejectedValue(new Error('no network')),
  proxify: (url: string) => url,
  refererOf: () => undefined,
}));

const card = (slug: string, title: string) =>
  `<a href="/hentai/${slug}" class="lh-list-item"> <img src="x.webp"> <div><h3 class="lh-list-title">${title}</h3></div></a>`;
const server = (lang: string, url: string, type: string) =>
  `<button data-lang="${lang}"></button><div class="chp-servers" data-lang="${lang}"><button data-embed-url="${url}" data-track-id="1" data-server-type="${type}"></button></div>`;

const pages: Record<string, string> = {
  '/hentai/serie':
    '<a href="/ver/serie-ova-1" class="ep-row" data-ep-num="1"></a><a href="/ver/serie-ova-10" class="ep-row" data-ep-num="10"></a><a href="/ver/serie-pv" class="ep-row" data-ep-num="2"></a>',
  '/ver/serie-ova-1':
    server('sub', 'https://x.com/sub.mp4', 'direct') +
    server('lat', 'https://x.com/lat.mp4?a=1&amp;b=2', 'direct'),
  '/ver/serie-pv': server('pv', 'https://x.com/pv.mp4', 'direct'),
};

beforeEach(() => {
  (axios.get as jest.Mock).mockImplementation(async (url: string) => {
    const path = url.replace('https://latinohentai.com', '');
    if (path.startsWith('/buscar.php'))
      return { data: card('serie-2', 'Serie 2') + card('serie', 'Serie &amp; Co') };
    if (pages[path]) return { data: pages[path] };
    throw new Error(`404 ${path}`);
  });
});

const api = new LatinoHentaiAPI();

test('matches the series by any of its titles', async () => {
  const match = await api.searchMatchInProvider(['Otro título', 'Serie & Co']);
  expect(match?.id).toBe('serie');
});

test('plays the dubbed server of the episode', async () => {
  const source = await api.getEpisodeSource('serie', 1);
  expect(source!.sources[0].url).toBe('https://x.com/lat.mp4?a=1&b=2');
});

test('a trailer or a missing episode is not a playable episode', async () => {
  expect(await api.getEpisodeSource('serie', 2)).toBeNull();
  expect(await api.getEpisodeSource('serie', 3)).toBeNull();
});
