import { ipcRenderer } from 'electron';
import { RefObject, useEffect, useRef } from 'react';

import { mediaPresence } from '../../../modules/presence';
import { Media } from '../../../types/anilistGraphQLTypes';

const EVENTS = ['playing', 'pause', 'seeked', 'ratechange'];

/** what is being watched, on the viewer's Discord */
const usePresence = (
  videoRef: RefObject<HTMLVideoElement>,
  media: Media,
  episode: number,
  episodeTitle: string | undefined,
  /** it stopped to load */
  waiting: boolean,
) => {
  const send = () => {
    const video = videoRef.current;
    if (!video) return;
    const { currentTime, duration, paused, playbackRate } = video;
    // a video that has not loaded says that it is paused
    const loading = !duration || (!paused && waiting);
    ipcRenderer.send(
      'update-presence',
      mediaPresence(media, episode, episodeTitle, {
        state: loading ? 'loading' : paused ? 'paused' : 'playing',
        time: currentTime,
        duration,
        rate: playbackRate,
      }),
    );
  };
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(send, [media.id, episode, episodeTitle, waiting]);

  useEffect(() => {
    const video = videoRef.current!;
    const update = () => sendRef.current();
    EVENTS.forEach((event) => video.addEventListener(event, update));
    return () => {
      EVENTS.forEach((event) => video.removeEventListener(event, update));
      ipcRenderer.send('update-presence');
    };
  }, []);
};

export default usePresence;
