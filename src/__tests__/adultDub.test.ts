import Store from 'electron-store';

import { checkAdultDub } from '../modules/latinoAvailability';
import { isLatino } from '../modules/latinoCatalog';
import { latinoHentai } from '../modules/providers/api';
import type { Media } from '../types/anilistGraphQLTypes';

jest.mock('electron-store', () => {
  const values: Record<string, any> = { source_flag: 'LATINO' };
  return jest.fn(() => ({
    get: (key: string) => values[key],
    set: (key: string, value: any) => {
      values[key] = value;
    },
  }));
});
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('../tauri/http', () => ({ browserFetch: jest.fn(), proxify: jest.fn(), refererOf: jest.fn() }));
jest.mock('../modules/providers/animejl', () => ({ comparable: jest.fn() }));
jest.mock('../modules/providers/henaojara', () => ({ comparable: jest.fn() }));
jest.mock('../modules/providers/api', () => ({
  latinoHentai: { key: 'lh', match: jest.fn(), episode: jest.fn() },
}));

const match = latinoHentai.match as jest.Mock;
const anime = (id: number, romaji: string, isAdult = true) =>
  ({ id, title: { romaji }, isAdult }) as Media;
const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

beforeEach(() => {
  match.mockReset().mockImplementation(async ({ titles: [title] }) => ({ id: title }));
  (latinoHentai.episode as jest.Mock).mockImplementation(async (id: string) =>
    id === 'Dubbed' ? { sources: [] } : null,
  );
});

test('the tag appears on the adult anime whose dub plays, and each is checked once', async () => {
  const [dubbed, subtitled] = [anime(1, 'Dubbed'), anime(2, 'Subtitled')];
  [dubbed, subtitled, anime(3, 'Dubbed', false)].forEach(checkAdultDub);
  await settled();
  expect([dubbed, subtitled].map(isLatino)).toEqual([true, false]);

  [dubbed, subtitled].forEach(checkAdultDub);
  await settled();
  expect(match).toHaveBeenCalledTimes(2);
});

test('an anime is checked again if the site was down', async () => {
  const media = anime(4, 'Dubbed');
  match.mockRejectedValueOnce(new Error('down'));
  checkAdultDub(media);
  await settled();
  expect(isLatino(media)).toBe(false);

  checkAdultDub(media);
  await settled();
  expect(isLatino(media)).toBe(true);
});

test('nothing is asked with the site turned off or without the Latino audio', async () => {
  const store = new Store();
  store.set('disabled_sites', ['lh']);
  checkAdultDub(anime(5, 'Dubbed'));
  store.set('disabled_sites', []);
  store.set('source_flag', 'ANIMEAV1_SUB');
  checkAdultDub(anime(5, 'Dubbed'));
  await settled();
  expect(match).not.toHaveBeenCalled();
});
