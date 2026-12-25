import { searchAllTitles } from '../modules/providers/parallelSearch';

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
