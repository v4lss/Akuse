/** @jest-environment node */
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
const episode = (path: string, number: number) =>
  `<a href="/ver/${path}" class="ep-row" data-ep-num="${number}"></a>`;
const server = (id: number, url: string, type = 'embed', lang = 'lat') =>
  `<button data-lang="${lang}"></button><div class="chp-servers" data-lang="${lang}"><button data-embed-url="${url}" data-track-id="${id}" data-server-type="${type}"></button></div>`;

const pages: Record<string, string> = {
  '/hentai/serie':
    episode('serie-1x1', 1) + episode('serie-1x10', 10) + episode('serie-pv', 2) + episode('serie-1x3', 3),
  '/hentai/serie-2': '',
  '/hentai/serie-doblada': episode('serie-doblada-1x3', 3),
  // the site labels both as Latino
  '/ver/serie-1x1':
    server(50, 'https://dood.re/e/sub') +
    server(51, 'https://mega.nz/embed/x') +
    server(90, 'https://dood.re/e/dub'),
  '/ver/serie-pv': server(7, 'https://x.com/pv.mp4', 'direct', 'pv'),
  '/ver/serie-1x3': server(60, 'https://dood.re/e/sub'),
  '/ver/serie-doblada-1x3':
    '<p>Ver Serie (Audio Latino) HD Online</p>' +
    server(70, 'https://x.com/deleted.mp4', 'direct') +
    server(71, 'https://x.com/lat.mp4?a=1&amp;b=2', 'direct') +
    server(95, 'https://x.com/sub.mp4', 'direct'),
};
const files: Record<string, string> = {
  sub: 'Serie - 01 [720p] [LatinoHentai]',
  dub: 'Serie - 01 [Audio Latino] [720p]',
};

beforeEach(() => {
  (axios.get as jest.Mock).mockImplementation(async (url: string) => {
    const path = url.replace('https://latinohentai.com', '');
    if (path.startsWith('/buscar.php'))
      return {
        data:
          card('otra', 'Serie 2') +
          card('serie-2', 'Se-rie &amp; Co') +
          card('serie', 'Serie &amp; Co'),
      };
    if (path in pages) return { data: pages[path] };
    const file = url.match(/dood\.re\/e\/(\w+)/)?.[1];
    if (file)
      return {
        data: `<title>${files[file]} - DoodStream</title> $.get('/pass_md5/1/${file}'`,
        request: { responseURL: `https://playmogo.com/e/${file}` },
      };
    const pass = url.match(/playmogo\.com\/pass_md5\/1\/(\w+)/)?.[1];
    if (pass) return { data: `https://cdn.com/${pass}/` };
    throw new Error(`404 ${path}`);
  });
  (axios.head as jest.Mock).mockImplementation(async (url: string) => {
    if (url.includes('deleted')) throw new Error('404');
  });
});

const api = new LatinoHentaiAPI();

test('matches every entry with one of the titles', async () => {
  const match = await api.searchMatchInProvider(['Otro título', 'Serie & Co']);
  expect(match?.id).toBe('serie-2,serie');
});

test('searches without the signs and words the site trips over', async () => {
  await api.search('Araiya-san!: Ore to Aitsu THE ANIMATION');
  expect((axios.get as jest.Mock).mock.lastCall[0]).toMatch(
    /\?q=araiya%20san%20ore%20to%20aitsu$/,
  );
});

test('plays the dub, not the subtitles labelled as Latino', async () => {
  const source = await api.getEpisodeSource('serie-2,serie', 1);
  expect(source!.sources[0].url).toContain('https://cdn.com/dub/');
  expect(source!.sources[0].headers).toEqual({ Referer: 'https://playmogo.com/' });
  expect(await source!.more()).toEqual([]);
});

test('nameless files are dubbed if the page is about the dub, except the ones added later', async () => {
  const source = await api.getEpisodeSource('serie,serie-doblada', 3);
  expect(source!.sources[0].url).toBe('https://x.com/lat.mp4?a=1&b=2');
  expect(await source!.more()).toEqual([]);
});

test('a trailer, a missing episode or one only subtitled is not in Latino', async () => {
  expect(await api.getEpisodeSource('serie', 2)).toBeNull();
  expect(await api.getEpisodeSource('serie', 3, true)).toBeNull();
  expect(await api.getEpisodeSource('serie', 4)).toBeNull();
});
