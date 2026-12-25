import Store from 'electron-store';
import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../../../modules/utils';
import {
  faForwardStep,
  faPause,
  faPlay,
  faPlus,
  faVolumeHigh,
  faVolumeLow,
  faVolumeXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { t } from '../../../modules/i18n';
import { ButtonMain } from '../Buttons';
import { SkipEvent } from '../../../types/aniskipTypes';
const STORE = new Store();

interface BottomControlsProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  containerRef: React.RefObject<HTMLDivElement>;
  currentTime?: number;
  duration?: number;
  buffered?: TimeRanges;
  skipEvents?: SkipEvent[];
  playVideo: () => void;
  pauseVideo: () => void;
  onClick?: (event: any) => void;
  onDblClick?: (event: any) => void;
  playing: boolean;
  onNextEpisode?: () => void;
  /** settings, episodes, picture-in-picture, fullscreen */
  rightControls?: React.ReactNode;
}

/** mute button + slider, like any player (synced with the video) */
const VolumeControl: React.FC<{
  videoRef: React.RefObject<HTMLVideoElement>;
}> = ({ videoRef }) => {
  const [volume, setVolume] = useState<number>(
    (STORE.get('volume') as number) ?? 1,
  );
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => {
      setVolume(video.volume);
      setMuted(video.muted);
    };
    sync();
    video.addEventListener('volumechange', sync);
    return () => video.removeEventListener('volumechange', sync);
  }, [videoRef]);

  const toggleMute = () => {
    if (videoRef.current) videoRef.current.muted = !videoRef.current.muted;
  };

  const changeVolume = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseFloat(event.target.value);
    if (!videoRef.current) return;
    videoRef.current.volume = value;
    videoRef.current.muted = value === 0;
    STORE.set('volume', value);
  };

  const shown = muted ? 0 : volume;
  return (
    <div className="volume-control">
      <button className="b-player" onClick={toggleMute}>
        <div className="tooltip">
          <FontAwesomeIcon
            className="i"
            icon={
              shown === 0 ? faVolumeXmark : shown <= 0.4 ? faVolumeLow : faVolumeHigh
            }
          />
          <span className="tooltip-text">
            {muted ? t('Unmute') : t('Mute')}
          </span>
        </div>
      </button>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={shown}
        onChange={changeVolume}
        style={{ ['--volume' as any]: `${shown * 100}%` }}
      />
    </div>
  );
};

const BottomControls: React.FC<BottomControlsProps> = ({
  videoRef,
  containerRef,
  currentTime,
  duration,
  buffered,
  skipEvents,
  playVideo,
  pauseVideo,
  onClick,
  onDblClick,
  playing,
  onNextEpisode,
  rightControls,
}) => {
  const videoTimelineRef = useRef<HTMLDivElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [progressBarWidth, setProgressBarWidth] = useState('0%');
  const [bufferedBarWidth, setBufferedBarWidth] = useState('0%');

  const [videoCurrentTime, setVideoCurrentTime] = useState('00:00');
  const [remainingTime, setRemainingTime] = useState('00:00');
  const [videoDuration, setVideoDuration] = useState('00:00');

  const [hoverTime, setHoverTime] = useState(0);
  const [hoverOffset, setHoverOffset] = useState(0);

  const introSkip = STORE.get('intro_skip_time') as number;
  const [showDuration, setShowDuration] = useState(
    STORE.get('show_duration') as boolean,
  );

  const [isHovering, setIsHovering] = useState(false);

  useEffect(() => {
    setVideoCurrentTime(formatTime(currentTime ?? 0));
    setVideoDuration(formatTime(duration ?? 0));
    setRemainingTime(formatTime((duration ?? 0) - (currentTime ?? 0)));
  }, [currentTime, duration]);

  useEffect(() => {
    if (!duration || !currentTime) return;

    const progress = (currentTime / duration) * 100;
    setProgressBarWidth(`${progress}%`);

    if (buffered && buffered.length > 0) {
      const bufferedEnd = buffered.end(buffered.length - 1);
      const bufferedProgress = (bufferedEnd / duration) * 100;
      setBufferedBarWidth(`${bufferedProgress}%`);
    }
  }, [currentTime, duration, buffered]);

  const updateTimeOnDragVisually = (event: MouseEvent) => {
    if (!videoTimelineRef.current || !duration) return;

    const rect = videoTimelineRef.current.getBoundingClientRect();
    const offsetX = Math.max(
      0,
      Math.min(event.clientX - rect.left, rect.width),
    );
    const percentage = offsetX / rect.width;
    const newTime = percentage * duration;

    setHoverOffset(offsetX);
    setHoverTime(newTime);

    setProgressBarWidth(`${(newTime / duration) * 100}%`);
    setVideoCurrentTime(formatTime(newTime));
    setRemainingTime(formatTime((duration ?? 0) - newTime));

    return newTime;
  };

  const updateTimeOnDrag = (event: MouseEvent) => {
    const newTime = updateTimeOnDragVisually(event);

    if (!videoRef.current || newTime === undefined) return;
    videoRef.current.currentTime = newTime;
  };

  useEffect(() => {
    if (!isDragging) playVideo();
  }, [isDragging]);

  const handleMouseDown = (event: React.MouseEvent) => {
    setIsDragging(true);
    pauseVideo();
    updateTimeOnDragVisually(event.nativeEvent);

    // the video only jumps on release: each jump is a new request to the server
    window.addEventListener('mousemove', updateTimeOnDragVisually);
    window.addEventListener('mouseup', stopDrag);
  };

  const stopDrag = (event: MouseEvent) => {
    updateTimeOnDrag(event);
    setIsDragging(false);

    window.removeEventListener('mousemove', updateTimeOnDragVisually);
    window.removeEventListener('mouseup', stopDrag);
  };

  const calculateHoverTime = (event: React.MouseEvent) => {
    if (!videoTimelineRef.current || !duration) return;

    const rect = videoTimelineRef.current.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const percentage = offsetX / rect.width;
    const newHoverTime = percentage * duration;

    setHoverOffset(offsetX);
    setHoverTime(newHoverTime);
  };

  const handleShowDuration = () => {
    const show = !showDuration;
    STORE.set('show_duration', show);
    setShowDuration(show);
  };

  const handleSkipIntro = () => {
    if (videoRef.current) {
      videoRef.current.currentTime += introSkip;
    }
  };

  return (
    <div
      className="bottom-controls"
      onClick={onClick}
      onDoubleClick={onDblClick}
    >
      <div className="skip-button">
        <ButtonMain
          text={introSkip}
          icon={faPlus}
          tint="light"
          onClick={handleSkipIntro}
        />
      </div>

      <div
        className={`video-timeline${isDragging ? ' is-dragging' : ''}`}
        ref={videoTimelineRef}
        onMouseMove={calculateHoverTime}
        onMouseDown={handleMouseDown}
        onMouseEnter={() => setIsHovering(true)}
        onMouseLeave={() => setIsHovering(false)}
      >
        <div className="progress-area">
          <div
            className="video-buffered-bar"
            style={{ width: bufferedBarWidth }}
          />
          <div
            className="video-progress-bar"
            style={{
              width: progressBarWidth,
            }}
          />

          <span
            className="hover-time-tooltip"
            style={{
              left: `${hoverOffset}px`,
              opacity: isDragging || isHovering ? '1' : '0',
            }}
          >
            {formatTime(hoverTime)}
          </span>
        </div>
      </div>

      <div className="controls-row">
        <div className="controls-left">
          <button
            className="b-player"
            onClick={() => (playing ? pauseVideo() : playVideo())}
          >
            <div className="tooltip">
              <FontAwesomeIcon className="i" icon={playing ? faPause : faPlay} />
              <span className="tooltip-text">
                {playing ? t('Pause') : t('Play')}
              </span>
            </div>
          </button>
          {onNextEpisode && (
            <button className="b-player" onClick={onNextEpisode}>
              <div className="tooltip">
                <FontAwesomeIcon className="i" icon={faForwardStep} />
                <span className="tooltip-text">{t('Next episode')}</span>
              </div>
            </button>
          )}
          <VolumeControl videoRef={videoRef} />
          <p className="video-time" onClick={handleShowDuration}>
            {videoCurrentTime}
            <span className="separator"> / </span>
            {showDuration ? videoDuration : `-${remainingTime}`}
          </p>
        </div>
        <div className="controls-right">{rightControls}</div>
      </div>
    </div>
  );
};

export default BottomControls;
