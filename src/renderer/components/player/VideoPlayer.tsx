import { translateEpisodeSummaries } from '../../../modules/spanishInfo';
import './styles/VideoPlayer.css';
import 'react-activity/dist/Dots.css';

import { ISource, ISubtitle, IVideo } from '@consumet/extensions';
import { faFastForward } from '@fortawesome/free-solid-svg-icons';
import { proxify, refererOf } from '../../../tauri/http';
import axios from 'axios';
import { ipcRenderer } from 'electron';
import Store from 'electron-store';
import Hls from 'hls.js';
import { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import toast, { Toaster } from 'react-hot-toast';

import { EPISODES_INFO_URL } from '../../../constants/utils';
import {
  getAnimeInfo,
  updateAnimeFromList,
  updateAnimeProgress,
} from '../../../modules/anilist/anilistApi';
import AniSkip from '../../../modules/aniskip';
import { getAnimeHistory, setAnimeHistory } from '../../../modules/history';
import { findMatch } from '../../../modules/latinoAvailability';
import { getSourceFromProvider } from '../../../modules/providers/api';
import {
  type EpisodeSource,
  qualityOf,
} from '../../../modules/providers/servers';
import { getActiveSource } from '../../../modules/sourceOverride';
import {
  formatTime,
  getAvailableEpisodes,
  getRandomDiscordPhrase,
  getSequel,
  getTitle,
} from '../../../modules/utils';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import { SkipEvent, SkipEventTypes } from '../../../types/aniskipTypes';
import { EpisodeInfo } from '../../../types/types';
import { ButtonMain } from '../Buttons';
import BottomControls from './BottomControls';
import MidControls from './MidControls';
import TopControls, { PlayerMenuButtons } from './TopControls';
import { t } from '../../../modules/i18n';
import { getSeasonFromTitles } from '../../../modules/utils';
import { RELEASES_URL } from '../../../constants/utils';

const STORE = new Store();
const style = getComputedStyle(document.body);
const videoPlayerRoot = document.getElementById('video-player-root');
const debounces: { [key: string]: NodeJS.Timeout } = {};

const debounce = (id: string, func: () => void, delay: number) => {
  const timeoutId = debounces[id];
  if (timeoutId) clearTimeout(timeoutId);
  debounces[id] = setTimeout(() => {
    func();
    delete debounces[id];
  }, delay);
};

const VideoPlayer: React.FC<{
  source: ISource | null;
  listAnimeData: ListAnimeData;
  providerAnimeId?: string;
  episodesInfo?: EpisodeInfo[];
  animeEpisodeNumber: number;
  show: boolean;
  loading: boolean;

  // when progress updates from video player,
  // this helps displaying the correct progress value
  onLocalProgressChange: (localprogress: number) => void;
  onChangeLoading: (value: boolean) => void;
  onClose: () => void;
}> = ({
  source,
  listAnimeData,
  providerAnimeId,
  episodesInfo,
  animeEpisodeNumber,
  show,
  loading,
  onLocalProgressChange,
  onChangeLoading,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [hlsData, setHlsData] = useState<Hls>();
  const hlsRef = useRef<Hls>();
  useEffect(() => () => hlsRef.current?.destroy(), []);

  // const [title, setTitle] = useState<string>(animeTitle); // may be needed in future features
  const [episodeNumber, setEpisodeNumber] = useState<number>(0);
  const [episodeTitle, setEpisodeTitle] = useState<string>('');
  const [episodeDescription, setEpisodeDescription] = useState<string>('');
  const [progressUpdated, setProgressUpdated] = useState<boolean>(false);
  const [activity, setActivity] = useState<boolean>(false);
  const [listAnime, setListAnime] = useState<ListAnimeData>(listAnimeData);
  // set after moving on to the sequel, which is another entry in the source
  const [sequelProviderId, setSequelProviderId] = useState<string>();
  const [episodeList, setEpisodeList] = useState<EpisodeInfo[] | undefined>(
    episodesInfo,
  );

  // the page's list can turn Spanish after the player opened
  useEffect(() => {
    if (episodesInfo) setEpisodeList(episodesInfo);
  }, [episodesInfo]);

  const isPlaying = () =>
    videoRef.current &&
    videoRef.current.currentTime > 0 &&
    !videoRef.current.paused &&
    !videoRef.current.ended &&
    videoRef.current.readyState > videoRef.current.HAVE_CURRENT_DATA;

  // Discord status: anime, season, episode and the episode's time
  // (start + end, so Discord shows the length and where you are)
  const presenceRef = useRef<any>(null);

  const sendPresence = () => {
    const base = presenceRef.current;
    if (!base) return;

    const video = videoRef.current;
    const duration = video?.duration ?? 0;
    const loaded = !!video && Number.isFinite(duration) && duration > 0;
    if (
      loaded &&
      !video.paused &&
      video.readyState > video.HAVE_CURRENT_DATA
    ) {
      const { currentTime, playbackRate } = video;
      const startTimestamp = Date.now() - (currentTime / playbackRate) * 1000;
      ipcRenderer.send('update-presence', {
        ...base,
        startTimestamp,
        endTimestamp: startTimestamp + (duration / playbackRate) * 1000,
      });
    } else {
      // paused or loading: Discord can't freeze its bar, so it is replaced
      // by the time the video is at
      const at = loaded
        ? `${formatTime(video.currentTime)} / ${formatTime(duration)} · `
        : '';
      ipcRenderer.send('update-presence', {
        ...base,
        state: `⏸ ${at}${base.state}`.slice(0, 128),
        startTimestamp: null,
      });
    }
  };

  useEffect(() => {
    if (!episodeTitle || episodeNumber < 1) return;

    const info = episodeList?.[episodeNumber];
    const season = info?.seasonNumber ?? getSeasonFromTitles(listAnime.media);
    // with a season, use its own episode number (e.g. S3 E13)
    const episode =
      info?.seasonNumber && info?.episodeNumber
        ? info.episodeNumber
        : episodeNumber;

    const label = season
      ? t('S{season} · Ep. {n}', { season, n: episode })
      : t('Ep. {n}', { n: episode });
    const title = info?.title?.en;
    const state = title ? `${label} · ${title}` : label;

    presenceRef.current = {
      watching: true,
      details: t('Watching {title}', {
        title:
          listAnime.media.title?.english ?? listAnime.media.title?.romaji ?? '',
      }).slice(0, 128),
      state: state.slice(0, 128),
      largeImageKey: listAnime.media.coverImage?.large || 'akuse',
      largeImageText: getTitle(listAnime.media),
      smallImageKey: 'icon',
      buttons: [
        {
          label: t('Download app'),
          url: RELEASES_URL,
        },
      ],
    };
    sendPresence();
  }, [episodeNumber, episodeTitle]);

  // controls
  const [showControls, setShowControls] = useState<boolean>(false);
  const [showPauseInfo, setShowPauseInfo] = useState<boolean>(false);
  const [showCursor, setShowCursor] = useState<boolean>(false);
  const [playing, setPlaying] = useState<boolean>(true);
  const [fullscreen, setFullscreen] = useState<boolean>(false);

  // Esc also leaves fullscreen: keep the state in step with the window
  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const [isSettingsShowed, setIsSettingsShowed] = useState<boolean>(false);
  const [showNextEpisodeButton, setShowNextEpisodeButton] =
    useState<boolean>(true);
  const [showPreviousEpisodeButton, setShowPreviousEpisodeButton] =
    useState<boolean>(true);
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);

  // timeline
  const [currentTime, setCurrentTime] = useState<number>();
  const [duration, setDuration] = useState<number>();
  const [buffered, setBuffered] = useState<TimeRanges>();
  // skip events
  const [skipEvents, setSkipEvents] = useState<SkipEvent[]>();
  const [showSkipEvent, setShowSkipEvent] = useState<boolean>(false);
  const [skipEvent, setSkipEvent] = useState<string>(
    t('Skip {name}', { name: t('Intro') }) + ' ',
  );
  const [previousSkipEvent, setPreviousSkipEvent] = useState<string>('');
  const [subtitleTracks, setSubtitleTracks] = useState<
    ISubtitle[] | undefined
  >();

  // keydown handlers
  const handleVideoPlayerKeydown = async (
    event: KeyboardEvent | React.KeyboardEvent<HTMLVideoElement>,
  ) => {
    if (event.keyCode === 229 || !videoRef?.current) return;

    const video = videoRef.current;

    switch (event.code) {
      case 'Space': {
        event.preventDefault();
        togglePlaying();
        break;
      }
      case 'ArrowLeft': {
        event.preventDefault();
        video.currentTime -= STORE.get('key_press_skip') as number;
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        video.volume = Math.min(video.volume + 0.1, 1);
        break;
      }
      case 'ArrowRight': {
        event.preventDefault();
        video.currentTime += STORE.get('key_press_skip') as number;
        break;
      }
      case 'ArrowDown': {
        event.preventDefault();
        video.volume = Math.max(video.volume - 0.1, 0);
        break;
      }
      case 'F11': {
        event.preventDefault();
        toggleFullScreen();
        break;
      }
    }
    switch (event.key) {
      case 'f': {
        event.preventDefault();
        toggleFullScreen();
        break;
      }
      case 'm': {
        event.preventDefault();
        toggleMute();
        break;
      }
      case 'p': {
        event.preventDefault();
        canPreviousEpisode(episodeNumber) &&
          (await changeEpisode(episodeNumber - 1));
        break;
      }
      case 'n': {
        event.preventDefault();
        canNextEpisode(episodeNumber) &&
          (await changeEpisode(episodeNumber + 1));
        break;
      }
    }
  };

  const handleKeydown = (event: React.KeyboardEvent<HTMLVideoElement>) => {
    if (videoRef.current) {
      handleVideoPlayerKeydown(event);
    }
  };

  useEffect(() => {
    const handleDocumentKeydown = (event: KeyboardEvent) => {
      if (videoRef.current) {
        handleVideoPlayerKeydown(event);
      }
    };

    document.addEventListener('keydown', handleDocumentKeydown);

    return () => {
      document.removeEventListener('keydown', handleDocumentKeydown);
    };
  }, [handleVideoPlayerKeydown]);

  const seekTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const reopenedRef = useRef(false);
  useEffect(() => () => clearTimeout(seekTimerRef.current), []);

  /**
   * Opens the same file again at the same minute. After several jumps in a row
   * the browser can stay on the connection of an earlier one, downloading all
   * that is in between: on a slow server it never arrives.
   */
  const reopenVideo = () => {
    const video = videoRef.current;
    if (!video || hlsRef.current) return;
    const { currentTime: time, paused, src } = video;
    reopenedRef.current = true;
    video.src = src;
    video.currentTime = time;
    if (!paused) playVideo();
    watchForStall();
  };

  const handleSeeking = () => {
    // once per jump: if it is still slow, watchForStall changes the server
    if (reopenedRef.current) return;
    const another = !!seekTimerRef.current;
    clearTimeout(seekTimerRef.current);
    seekTimerRef.current = setTimeout(
      () => {
        seekTimerRef.current = undefined;
        if (videoRef.current?.seeking) reopenVideo();
      },
      another ? 1000 : 5000,
    );
  };

  const handleSeeked = () => {
    clearTimeout(seekTimerRef.current);
    seekTimerRef.current = undefined;
    reopenedRef.current = false;
    onChangeLoading(false);
    handleHistoryUpdate();
    setSkipEvent(skipEvent + ' '); /* little hacky but it'll do for now. */
    setPreviousSkipEvent('');
    handleSkipEvents();
    if (!videoRef.current?.paused) setPlaying(true);
  };

  const handleWaiting = () => {
    onChangeLoading(true);
    setPlaying(false);
    sendPresence();

    if (videoRef.current?.seeking) return watchForStall();
    const now = Date.now();
    stallsRef.current = stallsRef.current
      .filter((time) => now - time < 120000)
      .concat(now);
    // it keeps stopping, even if it comes back each time
    if (stallsRef.current.length >= 4) switchServer(true);
    else watchForStall();
  };

  // the servers of this episode: to change the quality, and for when the one
  // in use stalls
  const serversRef = useRef<{
    source?: ISource;
    all?: Promise<IVideo[]>;
    playing?: IVideo;
    failed: string[];
  }>({ failed: [] });
  const stallsRef = useRef<number[]>([]);
  const stallTimerRef = useRef<ReturnType<typeof setTimeout>>();
  useEffect(
    () => () => {
      clearTimeout(stallTimerRef.current);
      serversRef.current = { failed: [] };
    },
    [],
  );

  const watchForStall = (seconds: number = 10) => {
    clearTimeout(stallTimerRef.current);
    stallTimerRef.current = setTimeout(() => {
      const video = videoRef.current;
      // paused by the user: leave it alone
      if (!video || (video.paused && video.readyState > 0)) return;
      if (video.readyState <= video.HAVE_CURRENT_DATA) switchServer(true);
    }, seconds * 1000);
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

  /** the best server of each quality, for the settings */
  const getQualities = async (): Promise<IVideo[]> => {
    const servers = serversRef.current;
    const all = await loadServers();
    const video = videoRef.current;
    if (servers !== serversRef.current || !servers.playing || !video?.videoWidth)
      return [];
    const qualities: IVideo[] = [
      {
        ...servers.playing,
        height: qualityOf(video.videoWidth, video.videoHeight),
      },
    ];
    for (const server of all)
      if (
        server.height &&
        Number(server.margin) > 0 &&
        !qualities.some(({ height }) => height === server.height)
      )
        qualities.push(server);
    return qualities.sort((a, b) => Number(b.height) - Number(a.height));
  };

  const changeQuality = (video: IVideo) => {
    if (!videoRef.current || video.url === serversRef.current.playing?.url)
      return;
    onChangeLoading(true);
    playSource(
      video,
      undefined,
      serversRef.current.source?.subtitles,
      videoRef.current.currentTime,
    );
  };

  /** plays the episode from its next server, at the same minute */
  const switchServer = async (slow: boolean): Promise<boolean> => {
    clearTimeout(stallTimerRef.current);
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

    const time = video.currentTime;
    toast(t('The server was failing. Switched to another one.'), {
      duration: 4000,
    });
    playSource(next, undefined, servers.source?.subtitles, time);
    return true;
  };

  useEffect(() => {
    onChangeLoading(loading);
  }, [loading]);

  const getSkipEvents = async (
    episode: number,
    video: IVideo,
    media = listAnime.media,
  ) => {
    const duration = videoRef.current?.duration;

    if (video && video.skipEvents) {
      const skipEvent = video.skipEvents as {
        intro?: {
          start: number;
          end: number;
        };
        outro?: {
          start: number;
          end: number;
        };
      };
      const result: SkipEvent[] = [];

      if (skipEvent.intro)
        result.push({
          episodeLength: duration ?? 0,
          interval: {
            startTime: skipEvent.intro.start,
            endTime: skipEvent.intro.end,
          },
          skipId: 'NON-API',
          skipType: 'op',
        });

      if (skipEvent.outro)
        result.push({
          episodeLength: duration ?? 0,
          interval: {
            startTime: skipEvent.outro.start,
            endTime: skipEvent.outro.end,
          },
          skipId: 'NON-API',
          skipType: 'ed',
        });

      setSkipEvents(result);
      return;
    }

    setSkipEvents(
      await AniSkip.getSkipEvents(
        media.idMal as number,
        episode ?? episodeNumber ?? animeEpisodeNumber,
        Number.isNaN(duration) ? 0 : duration,
      ),
    );
  };

  useEffect(() => {
    if (source !== null) {
      const bestVideo = getBestQualityVideo(source.sources);
      serversRef.current = { source, failed: [] };
      playSource(bestVideo, source.headers, source.subtitles);

      // resume from tracked progress
      const animeId = (listAnime.media.id ||
        (listAnime.media.mediaListEntry &&
          listAnime.media.mediaListEntry.id)) as number;
      const animeHistory = getAnimeHistory(animeId);

      if (animeHistory !== undefined) {
        const currentEpisode = animeHistory.history[animeEpisodeNumber];
        if (currentEpisode !== undefined && videoRef?.current) {
          videoRef.current.currentTime = currentEpisode.time;
        }
      }
      setEpisodeNumber(animeEpisodeNumber);
      setEpisodeTitle(
        episodeList
          ? (episodeList[animeEpisodeNumber]?.title?.en ??
              t('Episode {n}', { n: animeEpisodeNumber }))
          : t('Episode {n}', { n: animeEpisodeNumber }),
      );
      setEpisodeDescription(
        episodeList ? (episodeList[animeEpisodeNumber]?.summary ?? '') : '',
      );

      setShowNextEpisodeButton(canNextEpisode(animeEpisodeNumber));
      setShowPreviousEpisodeButton(canPreviousEpisode(animeEpisodeNumber));
      getSkipEvents(animeEpisodeNumber, bestVideo);
    }
  }, [source]);

  const setSubtitleTrack = (subtitleTrack: ISubtitle) => {
    if (!videoRef.current) return;

    let track;
    if ((track = videoRef.current.querySelector('track'))) {
      track.track.mode = 'disabled';
      track.remove();
    }

    track = document.createElement('track');
    track.setAttribute('kind', 'captions');
    track.setAttribute('src', proxify(subtitleTrack.url));
    videoRef.current.appendChild(track);

    track.track.mode = 'showing';
  };

  const getBestQualityVideo = (videos: IVideo[]): IVideo => {
    const qualityOrder = ['1080p', '720p', '480p', '360p', 'default', 'backup'];

    videos.sort((a, b) => {
      const indexA = qualityOrder.indexOf(a.quality || 'default');
      const indexB = qualityOrder.indexOf(b.quality || 'default');

      if (indexA < indexB) return -1;
      if (indexA > indexB) return 1;
      return 0;
    });

    return videos[0];
  };

  const playSource = (
    video: IVideo,
    sourceHeaders?: any,
    subtitles?: ISubtitle[],
    startTime?: number,
  ) => {
    hlsRef.current?.destroy();
    hlsRef.current = undefined;
    setHlsData(undefined);
    serversRef.current.playing = video;
    stallsRef.current = [];
    clearTimeout(seekTimerRef.current);
    seekTimerRef.current = undefined;
    reopenedRef.current = false;
    watchForStall(15);
    const headers = video?.headers ?? sourceHeaders;

    if (video?.isM3U8) {
      playHlsVideo(video, headers, subtitles, startTime);
    } else {
      if (videoRef.current) {
        // direct files (mp4): start playing once the metadata is loaded
        videoRef.current.addEventListener(
          'loadedmetadata',
          () => playVideoAndSetTime(),
          { once: true },
        );
        videoRef.current.src = proxify(video.url, refererOf(headers));
        if (startTime) videoRef.current.currentTime = startTime;
      }
    }
  };

  const playHlsVideo = (
    video: IVideo,
    headers?: any,
    subtitles?: ISubtitle[],
    startTime?: number,
  ) => {
    const url = video.url;
    try {
      if (Hls.isSupported() && videoRef.current) {
        const referer = refererOf(headers);
        var hls = new Hls({
          startPosition: startTime || -1,
          // load further ahead than the default 30 s
          maxBufferLength: 90,
          // playlists and segments through the Rust proxy (CORS, Referer)
          xhrSetup: (xhr, url) => xhr.open('GET', proxify(url, referer), true),
        });
        hlsRef.current = hls;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) handleVideoError();
        });
        hls.loadSource(url);
        if (
          subtitles?.some(
            (value) =>
              value.lang &&
              value.lang !== 'Thumbnails' &&
              value.lang !== 'thumbnails',
          )
        ) {
          const tracks = subtitles;
          setSubtitleTracks(tracks);

          videoRef.current.addEventListener('loadeddata', () => {
            if (!videoRef.current) return;

            const lastUsed = STORE.get('subtitle_language') as string;

            let currentTrack =
              tracks.find(
                (value) =>
                  value.lang.substring(0, lastUsed.length) ===
                  (lastUsed as string),
              ) ?? tracks[0];

            setSubtitleTrack(currentTrack);
          });
        }
        hls.attachMedia(videoRef.current);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (videoRef.current) {
            hls.currentLevel = hls.levels.length - 1;
            playVideoAndSetTime();
            setHlsData(hls);
          }
        });
      }
    } catch (error) {
      console.log(error);
    }
  };

  const handleHistoryUpdate = () => {
    const video = videoRef.current;
    const cTime = video?.currentTime;
    // nothing loaded or played yet: keep the position saved before
    if (!cTime || !video?.duration) return;

    const animeId = (listAnime.media.id ||
      (listAnime.media.mediaListEntry &&
        listAnime.media.mediaListEntry.id)) as number;
    if (animeId === null || animeId === undefined || episodeNumber === 0)
      return;

    const entry = getAnimeHistory(animeId) ?? {
      history: {},
      data: listAnime,
    };

    entry.history[episodeNumber] = {
      time: cTime,
      timestamp: Date.now(),
      duration: video?.duration,
      data: episodeList?.[episodeNumber],
    };

    setAnimeHistory(entry);
    onLocalProgressChange(episodeNumber - 1);
  };

  const playVideo = () => {
    if (videoRef.current) {
      try {
        if (!isPlaying()) {
          setPlaying(true);
          videoRef.current.play().catch((error) => {
            // AbortError = play() interrupted by pause/close: expected
            if (error?.name !== 'AbortError') console.log(error);
          });
        }
      } catch (error) {
        console.log(error);
      }
    }
  };

  const pauseVideo = () => {
    if (videoRef.current) {
      try {
        setPlaying(false);
        videoRef.current.pause();
        handleHistoryUpdate();
      } catch (error) {
        console.log(error);
      }
    }
  };

  const togglePlayingWithoutPropagation = (event: any) => {
    if (event.target !== event.currentTarget) return;
    togglePlaying();
  };

  // `playing` is also false while it loads, and pausing must work then too
  const togglePlaying = () => {
    try {
      videoRef.current?.paused ? playVideo() : pauseVideo();
    } catch (error) {
      console.log(error);
    }
  };

  const playVideoAndSetTime = () => {
    try {
      if (videoRef.current) {
        setTimeout(() => {
          playVideo();
          setCurrentTime(videoRef.current?.currentTime);
          setDuration(videoRef.current?.duration);
          onChangeLoading(false);
        }, 1000);
      }
    } catch (error) {
      console.log(error);
    }
  };

  const updateCurrentProgress = (completed: boolean = true) => {
    // nothing was played (e.g. the source was not found): don't touch AniList
    if (!episodeNumber || episodeNumber < 1) return;

    const status = listAnime.media.mediaListEntry?.status;
    const savedProgress = listAnime.media.mediaListEntry?.progress ?? 0;
    // an episode left halfway is not watched yet
    const progress = completed ? episodeNumber : episodeNumber - 1;
    // never lower the progress when rewatching an older episode
    const lowersProgress =
      status === 'CURRENT' || status === 'PAUSED'
        ? progress <= savedProgress
        : (status === 'COMPLETED' || status === 'REPEATING') && !completed;

    if ((STORE.get('logged') as boolean) && !lowersProgress) {
      switch (status) {
        case 'CURRENT': {
          updateAnimeProgress(listAnime.media.id!, progress);
          break;
        }
        case 'REPEATING':
        case 'COMPLETED': {
          updateAnimeFromList(
            listAnime.media.id,
            'REPEATING',
            undefined,
            progress,
          );
          break;
        }
        default: {
          updateAnimeFromList(
            listAnime.media.id,
            'CURRENT',
            undefined,
            progress,
          );
        }
      }
    }

    setProgressUpdated(true);
    onLocalProgressChange(progress);
  };

  const handleSkipEvents = () => {
    const video = videoRef.current;
    if (!video || previousSkipEvent === skipEvent) return;

    if (skipEvents && skipEvents.length > 0) {
      const currentEvent = AniSkip.getCurrentEvent(
        currentTime ?? 0,
        skipEvents,
      );

      if (currentEvent) {
        const eventName = AniSkip.getEventName(currentEvent);
        if (skipEvent !== t('Skip {name}', { name: t(eventName ?? '') })) {
          debounce(
            'skip',
            () => {
              setShowSkipEvent(false);
              setPreviousSkipEvent(t('Skip {name}', { name: t(eventName ?? '') }));
            },
            5000,
          );
        }

        setShowSkipEvent(true);
        setSkipEvent(t('Skip {name}', { name: t(eventName ?? '') }));
      } else {
        setShowSkipEvent(false);
      }
    }
  };

  const handleTimeUpdate = () => {
    if (!videoRef.current?.paused) {
      setPlaying(true);
      onChangeLoading(false);
    }

    const cTime = videoRef.current?.currentTime;
    const dTime = videoRef.current?.duration;

    handleSkipEvents();

    try {
      if (cTime && dTime) {
        setShowPauseInfo(false);
        setCurrentTime(cTime);
        setDuration(dTime);
        setBuffered(videoRef.current?.buffered);
        // handleHistoryUpdate();

        if (
          (cTime * 100) / dTime > 85 &&
          (STORE.get('update_progress') as boolean) &&
          !progressUpdated
        ) {
          // when updating progress, put the anime in current if it wasn't there
          updateCurrentProgress();
        }
      }
    } catch (error) {
      console.log(error);
    }
  };

  const handleVideoPause = () => {
    setShowPauseInfo(false);
    setShowControls(true);
    setShowCursor(true);
    debounce(
      'pauseInfo',
      () => {
        !isSettingsShowed && !isDropdownOpen && setShowPauseInfo(true); // first one maybe useless
      },
      7500,
    );
    debounce(
      'pauseControl',
      () => {
        if (!isDropdownOpen) {
          setShowControls(false);
          setShowCursor(false);
        }
      },
      2000,
    );
  };

  const handleVideoEnd = () => {
    if ((STORE.get('autoplay_next') as boolean) === true) {
      canNextEpisode(episodeNumber) && changeEpisode(episodeNumber + 1);
    }
  };

  const handleMouseMove = () => {
    if (!showControls) {
      setShowPauseInfo(false);
      setShowControls(true);
      setShowCursor(true);
    }

    debounce(
      'pauseInfo',
      () => {
        try {
          if (videoRef.current && videoRef.current.paused && !isDropdownOpen) {
            setShowPauseInfo(true);
          }
        } catch (error) {
          console.log(error);
        }
      },
      7500,
    );

    debounce(
      'pauseControl',
      () => {
        if (!isDropdownOpen) {
          setShowControls(false);
          setShowCursor(false);
        }
      },
      2000,
    );

    const video = videoRef.current;
    if (!video) return;

    if (skipEvents && skipEvents.length > 0) {
      const currentEvent = AniSkip.getCurrentEvent(
        currentTime ?? 0,
        skipEvents,
      );

      if (!currentEvent) return;

      const eventName = AniSkip.getEventName(currentEvent);
      setShowSkipEvent(true);
      debounce(
        'skip',
        () => {
          setShowSkipEvent(false);
          setPreviousSkipEvent(t('Skip {name}', { name: t(eventName ?? '') }));
        },
        5000,
      );
    }
  };

  const handleVideoError = async () => {
    const video = videoRef.current;
    // the server cut the connection halfway: try it once more
    if (video?.currentTime && !reopenedRef.current && !hlsRef.current)
      return reopenVideo();
    // the source gave a link to a file that no longer exists
    if (await switchServer(false)) return;
    onChangeLoading(false);
    toast.error(t('This video could not be loaded. Try the other language.'), {
      duration: 6000,
    });
  };

  const handleExit = async () => {
    handleHistoryUpdate();
    if (document.fullscreenElement) {
      setFullscreen(false);
      document.exitFullscreen();
    }

    if (
      videoRef.current &&
      videoRef.current === document.pictureInPictureElement
    ) {
      await document.exitPictureInPicture();
    }

    presenceRef.current = null;
    onClose();
    if (STORE.get('update_progress'))
      updateCurrentProgress((currentTime ?? 0) > (duration ?? 0) * 0.85);

    ipcRenderer.send('update-presence', {
      details: t('🌸 Watch anime without ads.'),
      state: getRandomDiscordPhrase(),
      startTimestamp: Date.now(),
      largeImageKey: 'icon',
      largeImageText: 'Akuse',
      smallImageKey: undefined,
      instance: true,
      buttons: [
        {
          label: t('Download app'),
          url: RELEASES_URL,
        },
      ],
    });
  };

  const toggleFullScreenWithoutPropagation = (event: any) => {
    if (event.target !== event.currentTarget) return;
    toggleFullScreen();
  };

  const handleDropdownToggle = (isDropdownOpen: boolean) => {
    // console.log(isDropdownOpen);
    setIsDropdownOpen(isDropdownOpen);
  };

  const toggleMute = () => {
    if (videoRef.current) {
      videoRef.current.muted = !videoRef.current.muted;
    }
  };

  // the 'fullscreenchange' listener updates the state once it happens
  const toggleFullScreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(console.error);
    else document.documentElement.requestFullscreen().catch(console.error);
  };

  const togglePiP = async () => {
    if (videoRef.current) {
      try {
        if (videoRef.current !== document.pictureInPictureElement) {
          await videoRef.current.requestPictureInPicture();
        } else {
          await document.exitPictureInPicture();
        }
      } catch (error) {
        console.log(error);
      }
    }
  };

  const getEpisodeCount = () => {
    const episodes =
      episodeList &&
      Object.values(episodeList).filter(
        (value) => !Number.isNaN(parseInt(value.episode ?? '0')),
      );

    return episodes?.length ?? 0;
  };

  const changeEpisode = async (
    episode: number | null, // null to play the current episode
    reloadAtPreviousTime?: boolean,
  ): Promise<boolean> => {
    onChangeLoading(true);

    const sequel = getSequel(listAnime.media);
    const lastEpisode =
      getAvailableEpisodes(listAnime.media) ?? getEpisodeCount();

    let episodeToPlay = episode || episodeNumber;
    let episodes = episodeList;
    let anime = listAnime;
    let providerId = sequelProviderId ?? providerAnimeId;
    let source: ISource | null = null;

    try {
      if (sequel && lastEpisode && episodeToPlay > lastEpisode) {
        anime = {
          id: null,
          mediaId: null,
          progress: null,
          media: await getAnimeInfo(sequel.id),
        };
        episodeToPlay = 1;
        providerId = (await findMatch(anime, getActiveSource()))?.id;
        episodes = await axios
          .get(`${EPISODES_INFO_URL}${sequel.id}`)
          .then(({ data }) => data?.episodes)
          .catch(() => undefined);
      }
      if (providerId)
        source = await getSourceFromProvider(providerId, episodeToPlay);
    } catch (error) {
      console.log(error);
    }

    var previousTime = 0;
    if (reloadAtPreviousTime && videoRef.current)
      previousTime = videoRef.current?.currentTime;

    const setData = (video: IVideo, headers?: any, subtitles?: ISubtitle[]) => {
      playSource(video, headers, subtitles);

      setEpisodeNumber(episodeToPlay);
      getSkipEvents(episodeToPlay, video, anime.media);
      setEpisodeTitle(
        episodes
          ? (episodes[episodeToPlay]?.title?.en ??
            t('Episode {n}', { n: episodeToPlay }))
          : t('Episode {n}', { n: episodeToPlay }),
      );
      setEpisodeDescription(
        episodes ? (episodes[episodeToPlay]?.summary ?? '') : '',
      );
      // loadSource(value.url, value.isM3U8 ?? false);
      setShowNextEpisodeButton(canNextEpisode(episodeToPlay, anime.media));
      setShowPreviousEpisodeButton(canPreviousEpisode(episodeToPlay));
      setProgressUpdated(false);

      try {
        if (videoRef.current && reloadAtPreviousTime)
          videoRef.current.currentTime = previousTime;
      } catch (error) {
        console.log(error);
      }

      onChangeLoading(false);
    };

    if (!source) {
      toast(t('Source not found.'), {
        style: {
          color: style.getPropertyValue('--font-2'),
          backgroundColor: style.getPropertyValue('--color-3'),
        },
        icon: '❌',
      });

      onChangeLoading(false);
      return false;
    }

    if (anime !== listAnime) {
      setListAnime(anime);
      setSequelProviderId(providerId);
      setEpisodeList(episodes);
      if (episodes)
        translateEpisodeSummaries(
          anime.media.id!,
          episodes as unknown as Record<string, EpisodeInfo>,
          (first) => setEpisodeList(first as unknown as EpisodeInfo[]),
        )
          .then((spanish) =>
            setEpisodeList(spanish as unknown as EpisodeInfo[]),
          )
          .catch(() => {});
    }

    const bestVideo = getBestQualityVideo(source.sources);
    serversRef.current = { source, failed: [] };

    setData(bestVideo, source.headers, source.subtitles);
    return true;
  };

  const canPreviousEpisode = (episode: number): boolean => {
    return episode !== 1;
  };

  const canNextEpisode = (
    episode: number,
    media = listAnime.media,
  ): boolean => {
    // a movie has no next episode (its sequel is a separate title)
    if (media.format === 'MOVIE') return false;
    const hasNext = episode !== getAvailableEpisodes(media);

    if (!hasNext) {
      const sequel = getSequel(media);

      if (!sequel) return false;
      return getAvailableEpisodes(sequel) !== null;
    }

    return hasNext;
  };

  const handleSkipEvent = () => {
    const video = videoRef.current;
    if (!video || !skipEvents) return;
    const currentEvent = AniSkip.getCurrentEvent(currentTime ?? 0, skipEvents);
    if (!currentEvent) return;
    if (currentEvent.skipType === SkipEventTypes.Outro) {
      const duration = video.duration - currentEvent.interval.endTime;
      console.log(duration);
      if (STORE.get('autoplay_next') && duration < 10) {
        canNextEpisode(episodeNumber) && changeEpisode(episodeNumber + 1);
      } else video.currentTime = currentEvent.interval.endTime;
    } else video.currentTime = currentEvent.interval.endTime;
  };

  return ReactDOM.createPortal(
    show && (
      <>
        <div className="player-backdrop" onClick={handleExit} />
        <div
          className={`container ${fullscreen ? 'fullscreen' : ''} ${showControls ? 'show-controls' : ''} ${showPauseInfo ? 'show-pause-info' : ''}`}
          onMouseMove={handleMouseMove}
          ref={containerRef}
        >
          <div className="pause-info">
            <div className="content">
              <h1 className="you-are-watching">{t('You are watching')}</h1>
              <h1 id="pause-info-anime-title">
                {getTitle(listAnime.media)}
              </h1>
              <h1 id="pause-info-episode-title">{episodeTitle}</h1>
              <h1 id="pause-info-episode-description">{episodeDescription}</h1>
            </div>
          </div>
          {showSkipEvent && !/ $/.test(skipEvent) && (
            <div
              className="skip-button"
              style={{
                zIndex: '1000',
                marginRight: '10px',
                marginBottom: '20px',
              }}
            >
              <ButtonMain
                text={skipEvent}
                icon={faFastForward}
                tint="light"
                onClick={handleSkipEvent}
              />
            </div>
          )}
          <div
            className={`shadow-controls ${showCursor ? 'show-cursor' : ''}`}
            onClick={togglePlayingWithoutPropagation}
            onDoubleClick={toggleFullScreenWithoutPropagation}
          >
            <TopControls
              listAnimeData={listAnime}
              episodeNumber={episodeNumber}
              episodeTitle={episodeTitle}
              onExit={handleExit}
              onClick={togglePlayingWithoutPropagation}
              onDblClick={toggleFullScreenWithoutPropagation}
            />
            <MidControls
              videoRef={videoRef}
              playing={playing}
              playVideo={playVideo}
              pauseVideo={pauseVideo}
              loading={loading}
              onClick={togglePlayingWithoutPropagation}
              onDblClick={toggleFullScreenWithoutPropagation}
            />
            <BottomControls
              videoRef={videoRef}
              containerRef={containerRef}
              currentTime={currentTime}
              duration={duration}
              skipEvents={skipEvents}
              buffered={buffered}
              playVideo={playVideo}
              pauseVideo={pauseVideo}
              onClick={togglePlayingWithoutPropagation}
              onDblClick={toggleFullScreenWithoutPropagation}
              playing={playing}
              onNextEpisode={
                showNextEpisodeButton
                  ? () => changeEpisode(episodeNumber + 1)
                  : undefined
              }
              rightControls={
                <PlayerMenuButtons
                  videoRef={videoRef}
                  hls={hlsData}
                  getQualities={getQualities}
                  onQualityChange={changeQuality}
                  listAnimeData={listAnime}
                  episodesInfo={episodeList}
                  episodeNumber={episodeNumber}
                  subtitleTracks={subtitleTracks}
                  showPreviousEpisodeButton={showPreviousEpisodeButton}
                  fullscreen={fullscreen}
                  onSubtitleTrack={setSubtitleTrack}
                  onFullScreentoggle={toggleFullScreen}
                  onPiPToggle={togglePiP}
                  onChangeEpisode={changeEpisode}
                  onDropdownToggle={handleDropdownToggle}
                />
              }
            />
          </div>
          <video
            id="video"
            playsInline
            ref={videoRef}
            onKeyDown={handleKeydown}
            onTimeUpdate={handleTimeUpdate}
            onPause={() => {
              handleVideoPause();
              sendPresence();
            }}
            onPlaying={() => {
              clearTimeout(stallTimerRef.current);
              sendPresence();
            }}
            onRateChange={sendPresence}
            onSeeking={handleSeeking}
            onSeeked={() => {
              handleSeeked();
              sendPresence();
            }}
            onWaiting={handleWaiting}
            onLoadedMetadata={sendPresence}
            onEnded={handleVideoEnd}
            onError={handleVideoError}
            crossOrigin="anonymous"
          ></video>
        </div>
        <Toaster />
      </>
    ),
    videoPlayerRoot!,
  );
};

export default VideoPlayer;
