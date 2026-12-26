jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('../tauri/http', () => ({
  browserFetch: jest.fn(),
  proxify: (url: string) => url,
  refererOf: () => undefined,
}));

import { invoke } from '@tauri-apps/api/core';
import { browserFetch } from '../tauri/http';
import {
  GOOD,
  firstSegment,
  mp4Quality,
  pickServer,
  qualityOf,
  resolve,
} from '../modules/providers/servers';

const video = (name: string) => ({ url: `https://${name}/v.mp4`, isM3U8: false });
const margins =
  (table: Record<string, [margin: number, delay: number, height?: number]>) =>
  async ({ url }: { url: string }) => {
    const [margin, delay, height = 1080] = table[new URL(url).hostname];
    await new Promise((resolve) => setTimeout(resolve, delay));
    return { margin, height };
  };

test('plays the first good server without waiting for the slow ones', async () => {
  const start = Date.now();
  const source = await pickServer(
    [video('slow'), video('good')],
    false,
    margins({ slow: [1, 300], good: [GOOD, 10] }),
  );
  expect(source!.sources[0].url).toContain('good');
  expect(Date.now() - start).toBeLessThan(250);
  expect((await source!.more()).map(({ url }) => url)).toEqual(['https://slow/v.mp4']);
});

test('none is good: takes the best and keeps the rest in order', async () => {
  const source = await pickServer(
    [video('dead'), video('a'), video('b')],
    false,
    margins({ dead: [0, 1], a: [0.4, 5], b: [0.9, 20] }),
  );
  expect(source!.sources[0].url).toContain('//b/');
  expect((await source!.more()).map(({ margin }) => margin)).toEqual([0.4, 0]);
});

test('skips servers it cannot open, and tests nothing when quick', async () => {
  expect(await pickServer(['https://unknown.com/embed/x'])).toBeNull();
  const test = jest.fn();
  const source = await pickServer([video('a')], true, test);
  expect(source!.sources[0].url).toContain('//a/');
  expect(test).not.toHaveBeenCalled();
});

test('opens Mega links, and skips the deleted ones', async () => {
  const file = { url: 'https://gfs1.userstorage.mega.co.nz/dl/x#key', title: 'Serie - 01.mp4' };
  (invoke as jest.Mock).mockResolvedValueOnce(file).mockRejectedValueOnce('Mega: -9');
  const link = 'https://mega.nz/embed/x#key';
  expect(await resolve(link)).toEqual({ ...file, isM3U8: false, quality: 'default' });
  expect(invoke).toHaveBeenCalledWith('mega_file', { link });
  expect(await resolve(link)).toBeNull();
});

test('finds the first segment of the best quality', async () => {
  const files: Record<string, string> = {
    'https://x/master.m3u8':
      '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100\nlow.m3u8\n#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=1,BANDWIDTH=900,RESOLUTION=1920x1080\nhd/list.m3u8\n',
    'https://x/hd/list.m3u8': '#EXTM3U\n#EXTINF:5,\nseg0.ts\n#EXTINF:5,\nseg1.ts\n',
  };
  expect(await firstSegment('https://x/master.m3u8', async (url) => files[url])).toEqual({
    url: 'https://x/hd/seg0.ts',
    seconds: 5,
    height: 1080,
  });
});

test('a sample that arrives in one piece is a fast server, an error page is not', async () => {
  const answer = (type: string, chunks: number[]) => ({
    ok: true,
    headers: new Map([
      ['content-type', type],
      ['content-range', 'bytes 0-262143/100000000'],
    ]),
    body: {
      getReader: () => ({
        read: async () => {
          const length = chunks.shift();
          return length ? { done: false, value: new Uint8Array(length) } : { done: true };
        },
      }),
    },
  });
  (browserFetch as jest.Mock).mockImplementation(async (url: string) =>
    url.includes('broken')
      ? answer('text/html; charset=utf-8', [4000])
      : answer('video/mp4', [256 * 1024]),
  );
  const source = await pickServer([video('broken'), video('whole')]);
  expect(source!.sources[0].url).toContain('whole');
  expect(source!.margin).toBeGreaterThan(GOOD);
  expect((await source!.more())[0].margin).toBe(0);
});

test('the best picture that plays well wins, even if a worse one answers first', async () => {
  const source = await pickServer(
    [video('hd'), video('fullhd'), video('slow4k')],
    false,
    margins({ hd: [4, 1, 720], fullhd: [GOOD, 60, 1080], slow4k: [0.5, 20, 2160] }),
  );
  expect(source!.sources[0].url).toContain('fullhd');
  expect((await source!.more()).map(({ height }) => height)).toEqual([720, 2160]);
});

test('reads the picture size, also of wide movies and old series', () => {
  const tkhd = (width: number, height: number) => {
    const box = new Uint8Array(100);
    box.set([0x74, 0x6b, 0x68, 0x64]);
    const view = new DataView(box.buffer);
    view.setUint16(80, width);
    view.setUint16(84, height);
    return [...box];
  };
  expect(mp4Quality(new Uint8Array([9, ...tkhd(0, 0), ...tkhd(1280, 720)]))).toBe(720);
  expect(mp4Quality(new Uint8Array(500))).toBe(0);
  expect(qualityOf(1440, 1080)).toBe(1080);
  expect(qualityOf(1920, 800)).toBe(1080);
  expect(qualityOf(960, 720)).toBe(720);
});
