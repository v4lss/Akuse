jest.mock('../tauri/http', () => ({
  browserFetch: jest.fn(),
  proxify: (url: string) => url,
  refererOf: () => undefined,
}));

import { browserFetch } from '../tauri/http';
import { GOOD, firstSegment, pickServer } from '../modules/providers/servers';

const video = (name: string) => ({ url: `https://${name}/v.mp4`, isM3U8: false });
const margins =
  (table: Record<string, [number, number]>) =>
  async ({ url }: { url: string }) => {
    const [margin, delay] = table[new URL(url).hostname];
    await new Promise((resolve) => setTimeout(resolve, delay));
    return margin;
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
  expect(await pickServer(['https://mega.nz/file/x'])).toBeNull();
  const test = jest.fn();
  const source = await pickServer([video('a')], true, test);
  expect(source!.sources[0].url).toContain('//a/');
  expect(test).not.toHaveBeenCalled();
});

test('finds the first segment of the best quality', async () => {
  const files: Record<string, string> = {
    'https://x/master.m3u8':
      '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=100\nlow.m3u8\n#EXT-X-STREAM-INF:AVERAGE-BANDWIDTH=1,BANDWIDTH=900\nhd/list.m3u8\n',
    'https://x/hd/list.m3u8': '#EXTM3U\n#EXTINF:5,\nseg0.ts\n#EXTINF:5,\nseg1.ts\n',
  };
  expect(await firstSegment('https://x/master.m3u8', async (url) => files[url])).toEqual({
    url: 'https://x/hd/seg0.ts',
    seconds: 5,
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
          return length ? { done: false, value: { length } } : { done: true };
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
