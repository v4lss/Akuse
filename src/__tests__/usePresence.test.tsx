import { render } from '@testing-library/react';
import { ipcRenderer } from 'electron';
import { useRef } from 'react';

import usePresence from '../renderer/components/player/usePresence';
import { Media } from '../types/anilistGraphQLTypes';

jest.mock('electron', () => ({ ipcRenderer: { send: jest.fn() } }));
jest.mock('../modules/presence', () => ({
  mediaPresence: (...args: { state: string }[]) => args[3].state,
}));

const Player = ({ waiting }: { waiting: boolean }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  usePresence(videoRef, { id: 1 } as Media, 5, undefined, waiting);
  return <video ref={videoRef} />;
};

// the engine of Linux says that nothing is loaded while the video goes on
test('Discord says that it plays as soon as it goes on', () => {
  Object.entries({ duration: 1440, paused: false, readyState: 2 }).forEach(
    ([name, value]) =>
      jest
        .spyOn(HTMLMediaElement.prototype, name as 'paused', 'get')
        .mockReturnValue(value as boolean),
  );
  const { rerender } = render(<Player waiting />);
  expect(ipcRenderer.send).toHaveBeenLastCalledWith('update-presence', 'loading');
  rerender(<Player waiting={false} />);
  expect(ipcRenderer.send).toHaveBeenLastCalledWith('update-presence', 'playing');
});
