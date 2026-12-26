import './styles/VideoPlayer.css';

import type { ISource } from '@consumet/extensions';
import {
  faArrowLeft,
  faCompress,
  faExpand,
  faForwardStep,
  faGear,
  faListUl,
  faPause,
  faPlay,
  faVolumeHigh,
  faVolumeXmark,
  faXmark,
  IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Store from 'electron-store';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import AniSkip from '../../../modules/aniskip';
import type { Episodes } from '../../../modules/episodesInfo';
import {
  getAnimeHistory,
  getEpisodeHistory,
  setAnimeHistory,
} from '../../../modules/history';
import { t } from '../../../modules/i18n';
import { OS } from '../../../modules/os';
import { getAvailableEpisodes, getTitle } from '../../../modules/utils';
import {
  resumeAt,
  updateListAfter,
  watchedEpisodes,
  WATCHED,
} from '../../../modules/watching';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import { SkipEvent, SkipEventTypes } from '../../../types/aniskipTypes';
import useLayer from '../../hooks/useLayer';
import EpisodesSection from '../EpisodesSection';
import Notice from '../Notice';
import PlayerMenu from './PlayerMenu';
import Timeline from './Timeline';
import usePlayback from './usePlayback';
import usePresence from './usePresence';

const STORE = new Store();
/** ms without touching anything until the controls leave */
const REST = 3000;
/** seconds the button to skip stays on its own; after that, with the controls */
const OFFERED = 8;

type Panel = 'episodes' | 'menu';
/** what the button over the bar does: go to the next episode, skip a part, or
    go forward when the parts are not known */
type Offer = 'next' | 'forward' | SkipEvent;

const IconButton: React.FC<
  {
    icon: IconDefinition;
    label: string;
  } & React.ButtonHTMLAttributes<HTMLButtonElement>
> = ({ icon, label, className = 'icon-button', ...props }) => (
  <button
    type="button"
    className={className}
    aria-label={label}
    title={label}
    {...props}
  >
    <FontAwesomeIcon icon={icon} aria-hidden="true" />
  </button>
);

const VideoPlayer: React.FC<{
  anime: ListAnimeData;
  episode: number;
  /** null while it is being looked for */
  source: ISource | null;
  episodes?: Episodes;
  /** picture while the video loads, when the episode has none */
  art?: string;
  /** plays another episode, or this one from the start of the search */
  onEpisode: (episode: number) => void;
  /** what comes after this one, also in the next season */
  onNext?: () => void;
  onClose: () => void;
}> = ({
  anime,
  episode,
  source,
  episodes,
  art,
  onEpisode,
  onNext,
  onClose,
}) => {
  const { media } = anime;
  const movie = media.format === 'MOVIE';
  const info = episodes?.[episode];
  const episodeTitle = info?.title?.es ?? info?.title?.en;
  const rootRef = useRef<HTMLDivElement>(null);

  const startAt = useMemo(
    () => resumeAt(getEpisodeHistory(media.id!, episode)),
    [source],
  );
  const { videoRef, events, ready, waiting, failed, play, getQualities } =
    usePlayback(source, startAt);
  usePresence(videoRef, media, episode, episodeTitle, waiting);

  // what was watched
  const save = (notify = false) => {
    const { currentTime: time, duration } = videoRef.current!;
    if (!time || !duration) return;
    const entry = getAnimeHistory(media.id!) ?? { history: {}, data: anime };
    entry.history[episode] = {
      time,
      timestamp: Date.now(),
      duration,
      data: info,
    };
    setAnimeHistory(entry, notify);
  };
  useEffect(() => {
    const timer = setInterval(() => {
      if (!videoRef.current?.paused) save();
    }, 30000);
    // Android can close an app that is not on the screen
    const hide = () => {
      if (!OS.isAndroid) return;
      if (!document.hidden) {
        wake();
        return;
      }
      videoRef.current!.pause();
      save();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [episode, info]);

  const leave = () => {
    const { currentTime, duration } = videoRef.current!;
    if (!currentTime || !duration) return;
    save(true);
    updateListAfter(media, episode, currentTime / duration >= WATCHED);
  };
  const exit = () => {
    leave();
    onClose();
  };
  const goTo = (action: () => void) => {
    leave();
    setPanel(undefined);
    action();
  };

  const [panel, setPanel] = useState<Panel>();
  const togglePanel = (name: Panel) =>
    setPanel(panel === name ? undefined : name);
  useLayer(
    true,
    () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else exit();
    },
    true,
  );
  useLayer(!!panel, () => setPanel(undefined));
  // the list opens at the episode that is playing
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'center' });
  }, [panel]);

  // the controls: they leave when nothing is touched
  const [awake, setAwake] = useState(true);
  const restTimer = useRef<ReturnType<typeof setTimeout>>();
  const wake = () => {
    setAwake(true);
    clearTimeout(restTimer.current);
    restTimer.current = setTimeout(() => {
      // the mouse or the keyboard is on one of them
      const used = `.player-ui :is(button, input):is(:focus-visible${
        window.matchMedia('(hover: hover)').matches ? ', :hover' : ''
      })`;
      if (rootRef.current?.querySelector(used)) wake();
      else setAwake(false);
    }, REST);
  };
  const loading = !source || !ready || waiting;
  const shown = awake || !!panel || !ready || failed;

  useEffect(() => {
    videoRef.current!.volume = (STORE.get('volume') as number) ?? 1;
    rootRef.current!.focus();
    wake();
    return () => {
      clearTimeout(restTimer.current);
      if (document.pictureInPictureElement) document.exitPictureInPicture();
      // the sequel opens its own player, and stays in fullscreen
      setTimeout(() => {
        if (document.querySelector('.player')) return;
        if (document.fullscreenElement) document.exitFullscreen();
        window.android?.player(false, false);
      }, 200);
    };
  }, []);

  const [paused, setPaused] = useState(true);
  // on Android: on its side, without the system bars, and awake while it plays
  useEffect(() => {
    window.android?.player(true, !paused);
  }, [paused]);
  const [volume, setVolume] = useState((STORE.get('volume') as number) ?? 1);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const update = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  }, []);

  const togglePlay = () => {
    wake();
    if (!source || failed) return;
    if (videoRef.current!.paused) play();
    else videoRef.current!.pause();
  };
  const move = (seconds: number) => {
    const video = videoRef.current!;
    if (video.duration)
      video.currentTime = Math.min(
        video.duration,
        Math.max(0, video.currentTime + seconds),
      );
  };
  const jump = (direction: number) =>
    move(direction * ((STORE.get('key_press_skip') as number) ?? 5));
  const changeVolume = (value: number) => {
    const video = videoRef.current!;
    video.volume = Math.min(1, Math.max(0, value));
    video.muted = false;
    STORE.set('volume', video.volume);
  };
  const toggleMute = () => {
    videoRef.current!.muted = !videoRef.current!.muted;
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(console.log);
  };

  // intros, endings and recaps
  const [parts, setParts] = useState<SkipEvent[]>([]);
  const [offer, setOffer] = useState<Offer>();
  /** the offer is new enough to show without the controls */
  const [fresh, setFresh] = useState(false);
  const skippedRef = useRef<string[]>([]);
  const countedRef = useRef(false);
  useEffect(() => {
    setParts([]);
    setOffer(undefined);
    skippedRef.current = [];
    countedRef.current = false;
    const video = videoRef.current!;
    if (!source || !media.idMal) return undefined;
    let alive = true;
    const load = async () => {
      const found = await AniSkip.getSkipEvents(
        media.idMal!,
        episode,
        video.duration,
      );
      if (alive) setParts(found);
    };
    video.addEventListener('loadedmetadata', load, { once: true });
    return () => {
      alive = false;
      video.removeEventListener('loadedmetadata', load);
    };
  }, [source]);

  const accept = (what: Offer) => {
    if (what === 'next') goTo(onNext!);
    else if (what === 'forward')
      move((STORE.get('intro_skip_time') as number) ?? 85);
    else videoRef.current!.currentTime = what.interval.endTime;
  };

  const handleTime = () => {
    const { currentTime: time, duration } = videoRef.current!;
    if (!duration) return;
    const part = AniSkip.getCurrentEvent(time, parts);
    const known = (type: string) =>
      parts.find(({ skipType }) => skipType === type);
    const ending = known(SkipEventTypes.Outro);
    // nothing is left after the ending: when it is not known, the last minute and a half
    const over = part
      ? part === ending && part.interval.endTime > duration - 10
      : time > (ending?.interval.endTime ?? duration - 90);

    let next: Offer | undefined = part;
    if (over && onNext) next = 'next';
    else if (!part && !movie && time < 300 && !known(SkipEventTypes.Intro))
      next = 'forward';
    setOffer(next);
    setFresh(
      next === 'next' || (!!part && time - part.interval.startTime < OFFERED),
    );

    if (
      part &&
      STORE.get('auto_skip') &&
      !skippedRef.current.includes(part.skipId)
    ) {
      skippedRef.current.push(part.skipId);
      accept(
        next === 'next' && STORE.get('autoplay_next') === false ? part : next!,
      );
      return;
    }
    // only the ending is left: it counts as watched even if akuse is closed here
    if (!countedRef.current && time / duration >= WATCHED) {
      countedRef.current = true;
      updateListAfter(media, episode, true);
    }
  };

  // without a list of what it depends on: it always has the latest functions
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const { ctrlKey, altKey, metaKey, defaultPrevented, repeat } = event;
      const on = event.target as HTMLElement;
      if (defaultPrevented || ctrlKey || altKey || metaKey) return;
      if (on !== document.body && !rootRef.current!.contains(on)) return;
      wake();
      const arrow = event.key.startsWith('Arrow');
      // keys that already do something where the focus is
      if (
        on.closest('.player-panel') ||
        (arrow && on.closest('.player-volume')) ||
        ([' ', 'Enter'].includes(event.key) && on.closest('button'))
      )
        return;

      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const action = {
        ' ': togglePlay,
        k: togglePlay,
        ArrowLeft: () => jump(-1),
        ArrowRight: () => jump(1),
        ArrowUp: () => changeVolume(videoRef.current!.volume + 0.1),
        ArrowDown: () => changeVolume(videoRef.current!.volume - 0.1),
        m: toggleMute,
        f: toggleFullscreen,
        F11: toggleFullscreen,
        n: () => onNext && goTo(onNext),
        p: () => episode > 1 && goTo(() => onEpisode(episode - 1)),
      }[key];
      if (!action) return;
      event.preventDefault();
      if (arrow || !repeat) action();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  const tapRef = useRef({ at: 0, side: 0 });
  const handleClick = ({ nativeEvent, timeStamp, clientX }: React.MouseEvent) => {
    if (panel) {
      setPanel(undefined);
      return;
    }
    if ((nativeEvent as PointerEvent).pointerType !== 'touch') {
      togglePlay();
      return;
    }
    // a finger shows and hides the controls; twice on a side, it jumps
    const side = Math.floor((clientX / window.innerWidth) * 3) - 1;
    const last = tapRef.current;
    tapRef.current = { at: timeStamp, side };
    if (side && side === last.side && timeStamp - last.at < 300) {
      jump(side);
      wake();
    } else if (awake) setAwake(false);
    else wake();
  };

  const stopped = paused || failed;
  const offerLabel = (what: Offer) => {
    if (what === 'next') return t('Next episode');
    if (what === 'forward')
      return t('Skip {n} s', { n: (STORE.get('intro_skip_time') as number) ?? 85 });
    return t('Skip {name}', { name: t(AniSkip.getEventName(what) ?? '') });
  };

  return createPortal(
    <div
      ref={rootRef}
      className="player tinted"
      style={{ '--tint': media.coverImage?.color } as React.CSSProperties}
      role="region"
      aria-label={t('Player')}
      tabIndex={-1}
      data-ready={ready ? '' : undefined}
      data-asleep={shown ? undefined : ''}
      data-panel={panel}
      onPointerMove={({ pointerType }) => pointerType !== 'touch' && wake()}
      onMouseDown={(event) => {
        // a click leaves the focus where it was: Space still pauses
        if ((event.target as Element).closest('button')) event.preventDefault();
      }}
    >
      <video
        ref={videoRef}
        playsInline
        crossOrigin="anonymous"
        {...events}
        onPlay={() => setPaused(false)}
        onPause={() => {
          setPaused(true);
          save();
        }}
        onSeeked={() => {
          events.onSeeked();
          save();
        }}
        onTimeUpdate={() => {
          events.onTimeUpdate();
          handleTime();
        }}
        onEnded={() => {
          if (onNext && STORE.get('autoplay_next') !== false) goTo(onNext);
          else wake();
        }}
        onVolumeChange={({ currentTarget }) =>
          setVolume(currentTarget.muted ? 0 : currentTarget.volume)
        }
        onClick={handleClick}
        onDoubleClick={({ nativeEvent }) => {
          if ((nativeEvent as PointerEvent).pointerType !== 'touch')
            toggleFullscreen();
        }}
      />
      {/* out of focus until the video starts */}
      <img
        className="still"
        src={info?.image ?? art}
        alt=""
        width={1280}
        height={720}
      />

      {loading && !failed && (
        <div className="player-wait" role="status">
          <span className="spinner" />
          <p className={source ? 'hidden-text' : undefined}>
            {source
              ? t('Loading')
              : t(movie ? 'Looking for the movie' : 'Looking for episode {n}', {
                  n: episode,
                })}
          </p>
        </div>
      )}
      {failed && (
        <div className="player-failed">
          <Notice
            title={t('This video could not be loaded')}
            text={t('No server of this source has it right now.')}
            onRetry={() => goTo(() => onEpisode(episode))}
          >
            <button type="button" className="button" onClick={exit}>
              {t('Back to its page')}
            </button>
          </Notice>
        </div>
      )}

      {/* any finger or mouse on them keeps them here */}
      <div className="player-ui" onPointerDown={wake} onPointerMove={wake}>
        <header>
          <IconButton icon={faArrowLeft} label={t('Back')} onClick={exit} />
          <div>
            <h1>{getTitle(media)}</h1>
            {!movie && (
              <p>
                {t('Episode {n}', { n: episode })}
                {episodeTitle && ` · ${episodeTitle}`}
              </p>
            )}
          </div>
        </header>

        <div className="player-bar">
          <span className="glass" />
          <Timeline videoRef={videoRef} parts={parts} />
          <div className="buttons">
            <IconButton
              className="player-play"
              icon={stopped ? faPlay : faPause}
              label={t(stopped ? 'Play' : 'Pause')}
              disabled={!source || failed}
              onClick={togglePlay}
            />
            {onNext && (
              <IconButton
                icon={faForwardStep}
                label={t('Next episode')}
                onClick={() => goTo(onNext)}
              />
            )}
            <div className="player-volume">
              <IconButton
                icon={volume ? faVolumeHigh : faVolumeXmark}
                label={t('Mute')}
                aria-pressed={!volume}
                onClick={toggleMute}
              />
              <input
                className="slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                aria-label={t('Volume')}
                style={{ '--at': volume } as React.CSSProperties}
                onChange={({ target }) => changeVolume(Number(target.value))}
              />
            </div>
            <span className="space" />
            {!movie && (getAvailableEpisodes(media) ?? 0) > 1 && (
              <IconButton
                icon={faListUl}
                label={t('Episodes')}
                aria-expanded={panel === 'episodes'}
                onClick={() => togglePanel('episodes')}
              />
            )}
            <IconButton
              icon={faGear}
              label={t('Quality and speed')}
              aria-expanded={panel === 'menu'}
              disabled={!ready}
              onClick={() => togglePanel('menu')}
            />
            {document.fullscreenEnabled && !OS.isAndroid && (
              <IconButton
                icon={fullscreen ? faCompress : faExpand}
                label={t(fullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen')}
                onClick={toggleFullscreen}
              />
            )}
          </div>
        </div>
      </div>

      {offer && !panel && !failed && (fresh || shown) && (
        <div className="player-offer">
          <button
            type="button"
            className={`button ${offer === 'next' ? 'primary' : ''}`}
            onClick={() => accept(offer)}
          >
            {offerLabel(offer)}
          </button>
        </div>
      )}

      {panel === 'menu' && (
        <PlayerMenu videoRef={videoRef} getQualities={getQualities} />
      )}
      {panel === 'episodes' && (
        <aside
          className="player-panel player-episodes glass"
          aria-label={t('Episodes')}
        >
          <IconButton
            className="icon-button close"
            icon={faXmark}
            label={t('Close')}
            onClick={() => setPanel(undefined)}
          />
          <div ref={listRef}>
            <EpisodesSection
              media={media}
              episodes={episodes}
              art={art}
              watched={watchedEpisodes(media.id!)}
              current={episode}
              onPlay={(chosen) =>
                chosen === episode
                  ? setPanel(undefined)
                  : goTo(() => onEpisode(chosen))
              }
            />
          </div>
        </aside>
      )}
    </div>,
    document.getElementById('video-player-root')!,
  );
};

export default VideoPlayer;
