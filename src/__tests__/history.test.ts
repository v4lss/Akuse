import {
  getHistoryEntries,
  setAnimeHistory,
  setHistory,
} from '../modules/history';

jest.mock('electron-store', () => class {
  get() {}
  set() {}
});

const entry = (id: number) =>
  ({ history: {}, data: { media: { id } } }) as any;

test('a cleared history does not come back with the next episode', () => {
  setAnimeHistory(entry(1));
  setHistory({ entries: {} });
  setAnimeHistory(entry(2));
  expect(Object.keys(getHistoryEntries())).toEqual(['2']);
});
