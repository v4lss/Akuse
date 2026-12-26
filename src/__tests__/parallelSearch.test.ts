/** @jest-environment node */
import { normalizeTitle } from '../modules/latinoCatalog';
import {
  almostSame,
  matchByTitle,
  searchAllTitles,
} from '../modules/providers/parallelSearch';

jest.mock('electron-store', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('../tauri/http', () => ({ browserFetch: jest.fn(), proxify: jest.fn(), refererOf: jest.fn() }));

const titles = Array.from({ length: 15 }, (_, i) => `title ${i}`);

test('never runs more than 6 searches at once', async () => {
  let running = 0;
  let most = 0;
  const searchFor = searchAllTitles(titles, async (query) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running -= 1;
    return [query];
  });
  const results = await Promise.all(titles.map(searchFor));
  expect(results.flat()).toEqual(titles);
  expect(most).toBe(6);
});

test('one failed search is skipped, all of them failing is an error', async () => {
  const some = searchAllTitles(['a', 'b'], async (query) => {
    if (query === 'a') throw new Error('timeout');
    return [query];
  });
  expect(await some('a')).toEqual([]);
  expect(await some('b')).toEqual(['b']);

  const none = searchAllTitles(['a', 'b'], async () => {
    throw new Error('site down');
  });
  await expect(Promise.all([none('a'), none('b')])).rejects.toThrow('site down');
});

describe('the same title spelled another way', () => {
  const same = (a: string, b: string) => almostSame(normalizeTitle(a), normalizeTitle(b));

  test.each([
    ['Fella Pure: Mitarashi-san Chi no Jijou', 'Fela Pure: Mitarashi-san Chi no Jijou'],
    ['Rance 01: Hikari wo Motomete', 'Rance 01: Hikari o Motomete The Animation'],
    ['Shinmai Shimai no Futari Gohan Houkoku', 'Shinmai Shimai no Futari Gohan Hōkoku'],
  ])('%s = %s', (a, b) => expect(same(a, b)).toBe(true));

  test.each([
    ['Kobayashi-san Chi no Maid Dragon', 'Kobayashi-san Chi no Maid Dragon S'],
    ['Senki Zesshou Symphogear G', 'Senki Zesshou Symphogear GX'],
    ['Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e 2nd Season', 'Youkoso Jitsuryoku Shijou Shugi no Kyoushitsu e III'],
    ['Higurashi no Naku Koro ni Kai', 'Higurashi no Naku Koro ni Rei'],
    ['Dragon Ball', 'Dragon Bell'],
  ])('%s is not %s', (a, b) => expect(same(a, b)).toBe(false));

  test('is only looked for when no title is exactly the same', async () => {
    const site = [
      { id: 'typo', title: 'Mitarashi-san Chi no Jijoo Zenbu' },
      { id: 'exact', title: 'Mitarashi-san Chi no Jijou Zenbu' },
    ];
    // it only finds the exact text, like most sites
    const search = (list: typeof site) =>
      jest.fn(async (query: string) =>
        list.filter(({ title }) => title.toLowerCase().includes(query.toLowerCase())),
      );
    const titles = ['Mitarashi-san Chi no Jijou Zenbu'];

    const both = search(site);
    expect((await matchByTitle(titles, both))?.id).toBe('exact');
    expect(both).toHaveBeenCalledTimes(1);

    const one = search(site.slice(0, 1));
    expect((await matchByTitle(titles, one))?.id).toBe('typo');
    expect(one).toHaveBeenLastCalledWith('mitarashi');
    expect(await matchByTitle(titles, one, { fits: () => false })).toBeNull();
  });
});
