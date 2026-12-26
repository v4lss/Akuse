import {
  continueWatching,
  listAfterEpisode,
  nextEpisode,
  progressLabel,
  resumeAt,
  watchedEpisodes,
} from '../modules/watching';

let mockEntry: object | null = null;
let mockHistory: object = {};

jest.mock('electron-store', () => class {
  get() {}
});
jest.mock('../modules/akuseAccount', () => ({ listEntry: () => mockEntry }));
jest.mock('../modules/history', () => ({
  getAnimeHistory: () => ({ history: mockHistory }),
}));
jest.mock('../modules/anilist/anilistApi', () => ({}));

const media = (extra: object = {}) => ({ id: 1, episodes: 12, ...extra }) as any;
const watched = (minutes: number, timestamp = 1) => ({
  time: minutes * 60,
  duration: 24 * 60,
  timestamp,
});

describe('next episode', () => {
  test('nothing watched: the first one', () => {
    expect(nextEpisode(media())).toMatchObject({ episode: 1, time: 0, aired: true });
  });

  test('left halfway: the same one, where it was left', () => {
    expect(nextEpisode(media(), { 3: watched(24), 4: watched(10, 2) })).toMatchObject({
      episode: 4,
      time: 600,
    });
  });

  test('only the ending was left: the one after it', () => {
    expect(nextEpisode(media(), { 4: watched(22) })).toMatchObject({ episode: 5, time: 0 });
  });

  test('watched further on another computer: goes by the list', () => {
    const list = media({ mediaListEntry: { progress: 8, status: 'CURRENT' } });
    expect(nextEpisode(list, { 3: watched(24) })).toMatchObject({ episode: 9 });
    // an old episode opened again does not hide the next one
    expect(nextEpisode(list, { 3: watched(5) })).toMatchObject({ episode: 9 });
  });

  test('all watched: nothing left', () => {
    expect(nextEpisode(media(), { 12: watched(24) })).toBeNull();
    expect(nextEpisode(media({ format: 'MOVIE', episodes: 1 }), { 1: watched(23) })).toBeNull();
  });

  test('the next one has not aired yet', () => {
    const airing = (airingAt: number) =>
      media({ nextAiringEpisode: { episode: 5, airingAt }, mediaListEntry: { progress: 4 } });
    const now = Date.now() / 1000;
    expect(nextEpisode(airing(now + 3600))).toMatchObject({ episode: 5, aired: false });
    // the saved data is old: it aired since then
    expect(nextEpisode(airing(now - 3600))).toMatchObject({ episode: 5, aired: true });
  });
});

test('an episode goes on where it was left, unless only the ending was', () => {
  expect(resumeAt(watched(10))).toBe(600);
  expect(resumeAt(watched(22))).toBe(0);
  expect(resumeAt(undefined)).toBe(0);
});

describe('the list after an episode', () => {
  const after = (status: any, progress: number, episode: number, completed = true) =>
    listAfterEpisode(media(), status && { status, progress }, episode, completed);

  test('a new or planned anime is being watched now', () => {
    expect(after(null, 0, 1, false)).toEqual({ status: 'CURRENT', progress: 0 });
    expect(after('PLANNING', 0, 1)).toEqual({ status: 'CURRENT', progress: 1 });
    expect(after('DROPPED', 5, 2)).toEqual({ status: 'CURRENT', progress: 5 });
  });

  test('the progress never goes back', () => {
    expect(after('CURRENT', 5, 3)).toBeNull();
    // left halfway: the ones before it count
    expect(after('CURRENT', 5, 6, false)).toBeNull();
    expect(after('PAUSED', 5, 8, false)).toEqual({ status: 'CURRENT', progress: 7 });
  });

  test('the last one completes it', () => {
    expect(after('CURRENT', 11, 12)).toEqual({ status: 'COMPLETED', progress: 12 });
    expect(after('CURRENT', 11, 12, false)).toBeNull();
    // the number of episodes is not known yet
    expect(
      listAfterEpisode(media({ episodes: null }), { status: 'CURRENT', progress: 11 }, 12, true),
    ).toEqual({ status: 'CURRENT', progress: 12 });
  });

  test('a completed anime is watched again', () => {
    expect(after('COMPLETED', 12, 1, false)).toBeNull();
    expect(after('COMPLETED', 12, 1)).toEqual({ status: 'REPEATING', progress: 1 });
    expect(after('COMPLETED', 12, 12)).toBeNull();
    expect(after('REPEATING', 1, 2)).toEqual({ status: 'REPEATING', progress: 2 });
    expect(after('REPEATING', 11, 12)).toEqual({ status: 'COMPLETED', progress: 12 });
  });
});

test('watched so far: the furthest of the list and this device, and again from the start', () => {
  mockHistory = { 1: watched(24, 20), 2: watched(24, 21), 5: watched(24, 5), 6: watched(3, 6) };
  mockEntry = null;
  expect(watchedEpisodes(1)).toBe(5);
  mockEntry = { status: 'COMPLETED', progress: 12 };
  expect(watchedEpisodes(1)).toBe(12);
  // the history still has the first time
  mockEntry = { status: 'REPEATING', progress: 2 };
  expect(watchedEpisodes(1)).toBe(2);
  mockHistory = {};
  mockEntry = null;
});

test('how far the viewer is, on the cards of the list', () => {
  const label = (status: string | null, progress: number, extra: object = {}) => {
    mockEntry = status ? { status, progress } : null;
    return progressLabel(media(extra));
  };
  expect(label('CURRENT', 5)).toBe('Vas por el 6 de 12');
  expect(label('CURRENT', 0)).toBe('Vas por el 1 de 12');
  expect(label('CURRENT', 5, { episodes: null })).toBe('Vas por el 6');
  // waiting for the next one, or for the first
  const airing = (episode: number) => ({
    nextAiringEpisode: { episode, airingAt: Date.now() / 1000 + 3600 },
  });
  expect(label('CURRENT', 5, airing(6))).toBe('Al día');
  expect(label('CURRENT', 0, airing(1))).toBeUndefined();
  // these say what the anime is
  expect(label('PLANNING', 0)).toBeUndefined();
  expect(label('COMPLETED', 12)).toBeUndefined();
  expect(label('CURRENT', 0, { format: 'MOVIE', episodes: 1 })).toBeUndefined();
  // without an account: what was watched on this device
  mockHistory = { 3: watched(10) };
  expect(label(null, 0)).toBe('Vas por el 3 de 12');
  mockHistory = {};
});

test('continue watching: last watched first, waiting for an episode at the end', () => {
  const entry = (id: number, extra: object = {}) =>
    ({ id, mediaId: id, media: media({ id, ...extra }) }) as any;
  const next = { episode: 2, airingAt: Date.now() / 1000 + 3600 };
  const list = [
    entry(1),
    entry(2, { nextAiringEpisode: next }),
    entry(3),
    entry(4, { mediaListEntry: { status: 'DROPPED', progress: 1 } }),
  ];
  const history = Object.fromEntries(
    [1, 2, 3, 4].map((id) => [id, { data: list[id - 1], history: { 1: watched(24, id * 10) } }]),
  );
  expect(continueWatching(list, history).map(({ anime }) => anime.media.id)).toEqual([3, 1, 2]);
});
