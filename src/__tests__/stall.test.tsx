import type { ISource } from '@consumet/extensions';
import { act, fireEvent, render } from '@testing-library/react';

import { OS } from '../modules/os';
import usePlayback from '../renderer/components/player/usePlayback';

jest.mock('electron-store', () => jest.fn(() => ({ get: jest.fn(), set: jest.fn() })));
jest.mock('@tauri-apps/api/core', () => ({ invoke: jest.fn() }));
jest.mock('../tauri/http', () => ({
  browserFetch: jest.fn(),
  proxify: (url: string) => url,
  refererOf: () => undefined,
}));

const Player = ({ source }: { source: ISource }) => {
  const { videoRef, events, waiting } = usePlayback(source, 0);
  return <video ref={videoRef} {...events} data-waiting={waiting} />;
};

const A = 'http://a/';
const B = 'http://b/';

/** a video that has not started, with these seconds downloaded */
const start = (loaded: number[][], ...urls: string[]) => {
  const source = { sources: urls.map((url) => ({ url, margin: 2 })) };
  const { container } = render(<Player source={source as unknown as ISource} />);
  const video = container.querySelector('video')!;
  Object.entries({
    paused: false,
    seeking: false,
    currentTime: 0,
    buffered: {
      get length() {
        return loaded.length;
      },
      start: (i: number) => loaded[i][0],
      end: (i: number) => loaded[i][1],
    },
  }).forEach(([name, value]) =>
    Object.defineProperty(video, name, { value, writable: true }),
  );
  return video;
};
const wait = (seconds: number) =>
  act(() => jest.advanceTimersByTimeAsync(seconds * 1000));

const { isLinux } = OS;
let setSrc: jest.SpyInstance<void, [string]>;
const opened = () => setSrc.mock.calls.map(([url]) => url);

beforeEach(() => {
  jest.useFakeTimers();
  setSrc = jest.spyOn(HTMLMediaElement.prototype, 'src', 'set');
  jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  jest.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation();
});
afterEach(() => {
  OS.isLinux = isLinux;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

// the engine of Linux gets stuck at times
test('a video that is downloaded and does not start is opened again', async () => {
  start([[0, 76]], A);
  await wait(26);
  expect(opened()).toEqual([A, A, A]);
});

// a file that the system cannot play
test('if that is not enough, it goes on from another server', async () => {
  start([[0, 76]], A, B);
  await wait(26);
  expect(opened()).toEqual([A, A, B]);
});

test('one that does not download goes on from another server', async () => {
  start([], A, B);
  await wait(26);
  expect(opened()).toEqual([A, B]);
});

// the engine of Linux waits for some 10 s of video
test('one that is about to start is not opened again', async () => {
  start([[0, 12]], A);
  await wait(26);
  expect(opened()).toEqual([A]);
});

// a server as fast as the episode takes that long to give them
test('Linux gets more time to load them', async () => {
  OS.isLinux = true;
  const video = start([[0, 11]], A, B);
  fireEvent.waiting(video);
  await wait(14);
  expect(opened()).toEqual([A]);
  await wait(2);
  expect(opened()).toEqual([A, B]);
});

test('a slow one with no other server is opened again if it gets stuck', async () => {
  const loaded: number[][] = [];
  start(loaded, A);
  await wait(16);
  expect(opened()).toEqual([A]);
  loaded.push([0, 30]);
  await wait(10);
  expect(opened()).toEqual([A, A]);
});

// what Linux says that is loaded can begin after the current second
test('one that has stopped many times is still watched', async () => {
  const video = start([[0, 75], [616, 640]], A);
  video.currentTime = 600;
  for (let i = 0; i < 4; i += 1) {
    fireEvent.waiting(video);
    await wait(2);
    fireEvent.playing(video);
  }
  fireEvent.waiting(video);
  await wait(11);
  expect(opened()).toEqual([A, A]);
});

test.each([true, false])('a server that keeps stopping is changed (Linux: %s)', async (linux) => {
  OS.isLinux = linux;
  const video = start([[0, 76]], A, B);
  for (let i = 0; i < 4; i += 1) {
    video.currentTime += 10;
    fireEvent.waiting(video);
    await wait(3);
    fireEvent.playing(video);
  }
  expect(opened()).toEqual([A, B]);
});

// its engine also stops to load after each jump
test('jumping many times on Linux is not a failure of the server', async () => {
  OS.isLinux = true;
  const video = start([[0, 76]], A, B);
  fireEvent.waiting(video);
  for (const second of [30, 600, 45, 1200, 300]) {
    video.currentTime = second;
    fireEvent.seeking(video);
    await wait(2);
    video.currentTime += 0.2;
    fireEvent.waiting(video);
    await wait(4);
    fireEvent.playing(video);
  }
  expect(opened()).toEqual([A]);
});

test('stopping for an instant is not a failure of the server', async () => {
  const video = start([[0, 76]], A, B);
  for (let i = 0; i < 6; i += 1) {
    fireEvent.waiting(video);
    await wait(0.3);
    fireEvent.playing(video);
    await wait(0.3);
  }
  expect(opened()).toEqual([A]);
});

test('one that goes on is left alone, and nothing covers it', async () => {
  const video = start([[0, 76]], A, B);
  fireEvent.waiting(video);
  expect(video.dataset.waiting).toBe('true');
  for (let i = 0; i < 30; i += 1) {
    await wait(1);
    video.currentTime += 1;
    fireEvent.timeUpdate(video);
  }
  expect(video.dataset.waiting).toBe('false');
  expect(opened()).toEqual([A]);
});

test('one that says it plays and does not move is opened again', async () => {
  const video = start([[0, 76]], A);
  fireEvent.waiting(video);
  fireEvent.canPlay(video);
  fireEvent.playing(video);
  await wait(11);
  expect(opened()).toEqual([A, A]);
});

// opening the file is slower than the jump on Linux
test.each([
  [5, false],
  [15, true],
])('a jump that takes %i s is opened again (Linux: %s)', async (after, linux) => {
  OS.isLinux = linux;
  const video = start([[0, 76]], A);
  Object.assign(video, { currentTime: 45, seeking: true });
  fireEvent.seeking(video);
  await wait(after - 1);
  expect(opened()).toEqual([A]);
  await wait(2);
  expect(opened()).toEqual([A, A]);
});

test('a jump that arrives with nothing loaded still says that it loads', async () => {
  const video = start([[0, 76]], A);
  fireEvent.waiting(video);
  fireEvent.seeked(video);
  expect(video.dataset.waiting).toBe('true');
});
