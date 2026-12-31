import { isLatino, latinoIds, setLatinoConfirmed } from '../modules/latinoCatalog';
import type { Media } from '../types/anilistGraphQLTypes';

jest.mock('electron-store', () => {
  const values: Record<string, any> = {
    source_flag: 'LATINO',
    latino_catalog: { version: 4, updatedAt: Date.now(), titles: ['new dub'] },
  };
  return jest.fn(() => ({
    get: (key: string) => values[key],
    set: (key: string, value: any) => {
      values[key] = value;
    },
  }));
});
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('../modules/providers/animejl', () => ({ comparable: jest.fn() }));
jest.mock('../modules/providers/henaojara', () => ({ comparable: jest.fn() }));
jest.mock('../constants/dubbed.json', () => [10, 20]);

test('the ids are those of the list, plus what was found and minus what is not dubbed', async () => {
  const { loadLatinoCatalog } = await import('../modules/latinoCatalog');
  await loadLatinoCatalog();
  expect(latinoIds()).toEqual([10, 20]);

  // seen on a card, by its title
  expect(isLatino({ id: 30, title: { romaji: 'New Dub' } } as Media)).toBe(true);
  // checked on its page
  setLatinoConfirmed(20, false);
  setLatinoConfirmed(40, true);
  isLatino({ id: 30, title: { romaji: 'New Dub' } } as Media);
  expect(latinoIds().sort()).toEqual([10, 30, 40]);
});
