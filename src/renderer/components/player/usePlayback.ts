import type { ISource, IVideo } from '@consumet/extensions';
import Hls from 'hls.js';
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import { t } from '../../../modules/i18n';
import {
  type EpisodeSource,
  qualityOf,
} from '../../../modules/providers/servers';
import { proxify, refererOf } from '../../../tauri/http';

export interface Quality {
  height: number;
  choose: () => void;
}

type Timer = ReturnType<typeof setTimeout>;

/**
 * Plays an episode and keeps it playing: when its server stalls or fails, the
 * next one goes on from the same minute.
 */
const usePlayback = (
  /** null while it is being looked for */
  source: ISource | null,
  /** second where it starts */
  startAt: number,
) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls>();
  /** there is a picture on screen */
  const [ready, setReady] = useState(false);
  /** it stopped to load */
  const [waiting, setWaiting] = useState(true);
  const [failed, setFailed] = useState(false);

  const serversRef = useRef<{
    source?: ISource;
    all?: Promise<IVideo[]>;
    playing?: IVideo;
    failed: string[];
  }>({ failed: [] });
  const stallsRef = useRef<number[]>([]);
  const stallTimer = useRef<Timer>();
  const seekTimer = useRef<Timer>();
  const reopenedRef = useRef(false);

  const play = () => {
    videoRef.current?.play().catch((error) => {
      // paused or closed before it started
      if (error?.name !== 'AbortError') console.log(error);
    });
  };

  /** every server of the episode, best first */
  const loadServers = (): Promise<IVideo[]> => {
    const servers = serversRef.current;
    const { sources = [], more } = (servers.source ??
      {}) as Partial<EpisodeSource>;
    servers.all ??= Promise.resolve(more?.() ?? [])
      .catch(() => [])
      .then((rest) => [...sources, ...rest]);
    return servers.all;
  };

  const watchForStall = (seconds = 10) => {
    clearTimeout(stallTimer.current);
    stallTimer.current = setTimeout(() => {
      const video = videoRef.current;
      // paused by the viewer: leave it alone
      if (!video || (video.paused && video.readyState > 0)) return;
      if (video.readyState <= video.HAVE_CURRENT_DATA) switchServer(true);
    }, seconds * 1000);
  };

  const playServer = (server: IVideo, time: number) => {
    const video = videoRef.current;
    if (!video) return;
    hlsRef.current?.destroy();
    hlsRef.current = undefined;
    serversRef.current.playing = server;
    stallsRef.current = [];
    clearTimeout(seekTimer.current);
    seekTimer.current = undefined;
    reopenedRef.current = false;
    setWaiting(true);
    watchForStall(15);
    const referer = refererOf(
      (server.headers as ISource['headers']) ??
        serversRef.current.source?.headers,
    );

    if (!server.isM3U8) {
      video.src = proxify(server.url, referer);
      video.currentTime = time;
      play();
      return;
    }
    const hls = new Hls({
      startPosition: time || -1,
      // load further ahead than the default 30 s
      maxBufferLength: 90,
      // playlists and segments through the Rust proxy (CORS, Referer)
      xhrSetup: (xhr, url) => xhr.open('GET', proxify(url, referer), true),
    });
    hlsRef.current = hls;
    hls.on(Hls.Events.ERROR, (_event, { fatal }) => {
      if (fatal) handleError();
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      hls.currentLevel = hls.levels.length - 1;
      play();
    });
    hls.loadSource(server.url);
    hls.attachMedia(video);
  };

  /** goes on from the next server; false: there is none */
  const switchServer = async (slow: boolean): Promise<boolean> => {
    clearTimeout(stallTimer.current);
    stallsRef.current = [];
    const servers = serversRef.current;
    const { playing } = servers;
    const all = await loadServers();
    // meanwhile the player was closed, or something else started
    const video = videoRef.current;
    if (
      servers !== serversRef.current ||
      playing !== servers.playing ||
      !video
    )
      return true;
    // or it was paused: a new server would start playing
    if (slow && video.paused && video.readyState > 0) return true;

    const next = all.find(
      ({ url, margin }) =>
        url !== playing?.url &&
        !servers.failed.includes(url) &&
        // one slower than the episode needs would stall too
        (!slow || Number(margin) >= 1),
    );
    if (!next) return false;
    if (playing) servers.failed.push(playing.url);
    toast(t('The server was failing. Switched to another one.'), {
      duration: 4000,
    });
    playServer(next, video.currentTime || startAt);
    return true;
  };

  /**
   * Opens the same file again at the same minute. After several jumps in a row
   * the browser can stay on the connection of an earlier one, downloading all
   * that is in between: on a slow server it never arrives.
   */
  const reopen = () => {
    const video = videoRef.current;
    if (!video || hlsRef.current) return;
    const { currentTime, paused, src } = video;
    reopenedRef.current = true;
    video.src = src;
    video.currentTime = currentTime;
    if (!paused) play();
    watchForStall();
  };

  const handleError = async () => {
    // the server cut the connection halfway: try it once more
    if (
      videoRef.current?.currentTime &&
      !reopenedRef.current &&
      !hlsRef.current
    )
      return reopen();
    // the source gave a link to a file that no longer exists
    if (await switchServer(false)) return undefined;
    clearTimeout(stallTimer.current);
    return setFailed(true);
  };

  useEffect(() => {
    const video = videoRef.current!;
    setFailed(false);
    setWaiting(true);
    serversRef.current = { source: source ?? undefined, failed: [] };
    const [best] = source?.sources ?? [];
    if (best) playServer(best, startAt);
    return () => {
      clearTimeout(stallTimer.current);
      clearTimeout(seekTimer.current);
      serversRef.current = { failed: [] };
      hlsRef.current?.destroy();
      hlsRef.current = undefined;
      // stops downloading, and the picture of this episode goes away
      video.removeAttribute('src');
      video.load();
    };
  }, [source]);

  /** the sizes this episode can be watched in, best first */
  const getQualities = async (): Promise<Quality[]> => {
    const levels = hlsRef.current?.levels ?? [];
    if (levels.length > 1)
      return levels
        .map(({ width, height }, index) => ({
          height: qualityOf(width, height),
          choose: () => {
            if (hlsRef.current) hlsRef.current.currentLevel = index;
          },
        }))
        .reverse();

    const servers = serversRef.current;
    const all = await loadServers();
    const video = videoRef.current;
    if (
      servers !== serversRef.current ||
      !servers.playing ||
      !video?.videoWidth
    )
      return [];
    const now = qualityOf(video.videoWidth, video.videoHeight);
    const qualities = new Map<number, IVideo>([[now, servers.playing]]);
    // each server has the episode in one size: the best of each
    all.forEach((server) => {
      const height = Number(server.height);
      if (height && Number(server.margin) > 0 && !qualities.has(height))
        qualities.set(height, server);
    });
    return [...qualities]
      .sort(([a], [b]) => b - a)
      .map(([height, server]) => ({
        height,
        choose: () => {
          if (server.url !== serversRef.current.playing?.url)
            playServer(server, videoRef.current?.currentTime ?? 0);
        },
      }));
  };

  /** for the video element */
  const events = {
    onError: () => {
      // taking the file away is not a failure
      if (videoRef.current?.hasAttribute('src') && !hlsRef.current)
        handleError();
    },
    onEmptied: () => setReady(false),
    onLoadedData: () => setReady(true),
    // paused while it was loading: `playing` does not come
    onCanPlay: () => setWaiting(false),
    onPlaying: () => {
      clearTimeout(stallTimer.current);
      setReady(true);
      setWaiting(false);
    },
    onWaiting: () => {
      setWaiting(true);
      if (videoRef.current?.seeking) {
        watchForStall();
        return;
      }
      const now = Date.now();
      stallsRef.current = stallsRef.current
        .filter((time) => now - time < 120000)
        .concat(now);
      // it keeps stopping, even if it comes back each time
      if (stallsRef.current.length >= 4) switchServer(true);
      else watchForStall();
    },
    onSeeking: () => {
      // once per jump: if it is still slow, watchForStall changes the server
      if (reopenedRef.current) return;
      const another = !!seekTimer.current;
      clearTimeout(seekTimer.current);
      seekTimer.current = setTimeout(
        () => {
          seekTimer.current = undefined;
          if (videoRef.current?.seeking) reopen();
        },
        another ? 1000 : 5000,
      );
    },
    onSeeked: () => {
      clearTimeout(seekTimer.current);
      seekTimer.current = undefined;
      reopenedRef.current = false;
      setWaiting(false);
    },
  };

  return { videoRef, events, ready, waiting, failed, play, getQualities };
};

export default usePlayback;
