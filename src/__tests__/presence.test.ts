import { mediaPresence, Playback } from '../modules/presence';

jest.mock('electron-store', () => class {
  get() {}
});

const NOW = 1_000_000_000;
beforeAll(() => jest.spyOn(Date, 'now').mockReturnValue(NOW));

const show = (
  media: object = {},
  video: Partial<Playback> = {},
  episodeTitle?: string,
) =>
  mediaPresence(
    { title: { english: 'An anime' }, format: 'TV', ...media } as any,
    5,
    episodeTitle,
    { state: 'playing', time: 600, duration: 1440, rate: 1, ...video },
  );

test('what is being watched, with the clock of the video', () => {
  expect(show({ siteUrl: 'https://anilist.co/anime/1' }, {}, 'The start')).toMatchObject({
    kind: 'watching',
    details: 'An anime',
    state: 'Episodio 5 · The start',
    startTimestamp: NOW - 600_000,
    endTimestamp: NOW + 840_000,
    url: 'https://anilist.co/anime/1',
  });
  // twice as fast: half the time is left
  expect(show({}, { rate: 2 })).toMatchObject({ endTimestamp: NOW + 420_000 });
});

test('there is no clock while the video is stopped', () => {
  const paused = show({}, { state: 'paused' });
  expect(paused).toMatchObject({ state: 'En pausa (10:00) · Episodio 5' });
  expect(paused).not.toHaveProperty('startTimestamp');
  const loading = show({}, { state: 'loading', duration: NaN });
  expect(loading).toMatchObject({ state: 'Episodio 5' });
  expect(loading).not.toHaveProperty('startTimestamp');
});

test('a movie and a song have no episodes', () => {
  expect(show({ format: 'MOVIE' })).toMatchObject({ kind: 'watching', state: 'Película' });
  expect(show({ format: 'MUSIC' })).toMatchObject({ kind: 'listening', state: 'Música' });
});

test('adult anime is shown without saying which one', () => {
  const adult = {
    isAdult: true,
    title: { english: 'Its name' },
    coverImage: { large: 'https://example.com/its-cover.jpg' },
    siteUrl: 'https://anilist.co/anime/1',
  };
  const card = show(adult, {}, 'Its episode');
  expect(card).toMatchObject({
    kind: 'watching',
    details: 'Un anime',
    state: 'Episodio 5',
    startTimestamp: NOW - 600_000,
    largeImageKey: 'icon',
  });
  expect(JSON.stringify(card)).not.toMatch(/its|anilist/i);
});

test('texts of a length that Discord takes', () => {
  expect(show({ title: { english: 'K' } })!.details.trim()).toHaveLength(2);
  expect(show({}, {}, 'x'.repeat(200))!.state).toHaveLength(128);
});
