import { act, render, renderHook } from '@testing-library/react';
import { ipcRenderer } from 'electron';

import SongPlayer from '../renderer/components/player/SongPlayer';
import { useBrowserSong } from '../renderer/components/player/usePresence';
import { ListAnimeData } from '../types/anilistAPITypes';
import { Media } from '../types/anilistGraphQLTypes';

jest.mock('electron', () => ({ ipcRenderer: { send: jest.fn() } }));
jest.mock('electron-store', () => class {
  get() {}
});
jest.mock('../modules/watching', () => ({}));

const media = {
  id: 1,
  format: 'MUSIC',
  title: { romaji: 'A song' },
  trailer: { site: 'youtube', id: 'abc' },
} as Media;

const { calls } = (ipcRenderer.send as jest.Mock).mock;
/** the last thing said to Discord; undefined: nothing is playing */
const shown = () => calls[calls.length - 1][1];
const song = { kind: 'listening', details: 'A song' };

test('a song is shown before YouTube answers, and then with its clock', () => {
  document.body.innerHTML =
    '<div id="root"></div><div id="video-player-root"></div>';
  const { unmount } = render(
    <SongPlayer anime={{ media } as ListAnimeData} onClose={jest.fn()} />,
  );
  expect(shown()).toMatchObject(song);
  expect(shown()).not.toHaveProperty('startTimestamp');

  window.dispatchEvent(
    new MessageEvent('message', {
      source: document.querySelector('iframe')!.contentWindow,
      data: JSON.stringify({
        info: { playerState: 1, currentTime: 3, duration: 283 },
      }),
    }),
  );
  expect(shown()).toMatchObject({ ...song, startTimestamp: expect.any(Number) });
  unmount();
  expect(shown()).toBeUndefined();
});

test('a song in the browser is shown until the viewer is back', () => {
  const { result, rerender } = renderHook(
    ({ active }) => useBrowserSong(media, active),
    { initialProps: { active: true } },
  );
  act(() => result.current());
  expect(shown()).toMatchObject(song);
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
  expect(shown()).toBeUndefined();

  // the page of another anime opens over it: what plays there is not undone
  act(() => result.current());
  expect(shown()).toMatchObject(song);
  rerender({ active: false });
  expect(shown()).toBeUndefined();
  const before = calls.length;
  rerender({ active: true });
  act(() => {
    window.dispatchEvent(new Event('focus'));
  });
  expect(calls).toHaveLength(before);
});
