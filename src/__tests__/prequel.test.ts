/** @jest-environment node */
import { getSourceFromProvider, searchAutomaticMatchInProvider } from '../modules/providers/api';

const mockEpisode = jest.fn();
let mockNumbers: number[] = [];

jest.mock('electron-store', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('../tauri/http', () => ({ browserFetch: jest.fn(), proxify: jest.fn(), refererOf: jest.fn() }));
// no other site has it
jest.mock('axios', () => ({ get: jest.fn(async () => ({ data: '' })) }));
jest.mock('../modules/providers/animeav1', () =>
  jest.fn(() => ({
    searchMatchInProvider: async ([title]: string[]) =>
      title === 'Serie' ? { id: 'serie' } : null,
    fetchMedia: async () => ({
      episodes: mockNumbers.map((number) => ({ number })),
    }),
    getEpisodeSource: (...args: any[]) => mockEpisode(...args),
  })),
);

const media = (romaji: string, episodes: number, relations: any[] = []) =>
  ({
    id: 1,
    format: 'TV',
    title: { romaji },
    episodes,
    relations: { edges: relations },
  }) as any;
const first = { relationType: 'PREQUEL', node: { ...media('Serie', 13), type: 'ANIME' } };
const upTo = (last: number) => Array.from({ length: last }, (_, i) => i + 1);
const matchOf = async (own: number) =>
  (
    await searchAutomaticMatchInProvider(
      { id: null, mediaId: null, progress: undefined, media: media('Serie: Final', own, [first]) } as any,
      'ANIMEAV1_SUB',
    )
  )?.id;

test('a season kept in the entry of the one before starts after its episodes', async () => {
  mockNumbers = upTo(25);
  const id = await matchOf(12);
  expect(id).toBe('av1:serie+13');

  await getSourceFromProvider(id!, 2, 'ANIMEAV1_SUB');
  expect(mockEpisode).toHaveBeenLastCalledWith('serie', 15, 'SUB', false);

  // the newest episode may not be there yet
  expect(await matchOf(13)).toBe('av1:serie+13');
  // an entry with only the first season, or with an extra of its own
  mockNumbers = upTo(13);
  expect(await matchOf(12)).toBeUndefined();
  mockNumbers = upTo(14);
  expect(await matchOf(12)).toBeUndefined();
});
