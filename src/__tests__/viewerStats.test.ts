import { viewerStats } from '../modules/viewerStats';

const anime = (id: number, duration: number | undefined, genres: string[]) =>
  ({ id: null, mediaId: null, media: { id, duration, genres } }) as any;

test('adds up only what was watched, the most watched genre first', () => {
  const library = [
    anime(1, 24, ['Action', 'Drama']),
    anime(2, 120, ['Drama']),
    anime(3, 24, ['Comedy']),
    // without a duration it counts, but adds no time
    anime(4, undefined, ['Sports']),
  ];
  const watched = { 1: 10, 2: 1, 3: 0, 4: 5 } as Record<number, number>;

  expect(viewerStats(library, (id) => watched[id])).toEqual({
    anime: 3,
    episodes: 16,
    minutes: 360,
    genres: [
      { genre: 'Drama', minutes: 360 },
      { genre: 'Action', minutes: 240 },
    ],
  });
});

test('nothing watched yet', () => {
  expect(viewerStats([], () => 0)).toEqual({
    anime: 0,
    episodes: 0,
    minutes: 0,
    genres: [],
  });
});
