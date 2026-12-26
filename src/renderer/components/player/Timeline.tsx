import Store from 'electron-store';
import { RefObject, useEffect, useReducer, useRef, useState } from 'react';

import { t } from '../../../modules/i18n';
import { formatTime } from '../../../modules/utils';
import { SkipEvent } from '../../../types/aniskipTypes';

const STORE = new Store();
const EVENTS = [
  'timeupdate',
  'durationchange',
  'progress',
  'seeking',
  'emptied',
];
/** --thumb in the styles: its centre never reaches the ends of the line */
const THUMB = 14;

/** where the video is, what is loaded, and the parts that can be skipped */
const Timeline: React.FC<{
  videoRef: RefObject<HTMLVideoElement>;
  parts: SkipEvent[];
}> = ({ videoRef, parts }) => {
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const [showTotal, setShowTotal] = useState(!!STORE.get('show_duration'));
  const rangeRef = useRef<HTMLInputElement>(null);
  /** second it is being dragged to: the video waits until it is let go */
  const [dragged, setDragged] = useState<number | null>(null);
  /** second under the pointer */
  const [pointed, setPointed] = useState<number | null>(null);

  useEffect(() => {
    const video = videoRef.current!;
    const range = rangeRef.current!;
    const jump = () => {
      video.currentTime = Number(range.value);
      setDragged(null);
    };
    EVENTS.forEach((event) => video.addEventListener(event, refresh));
    // React's onChange is the native `input`: this one comes when it is let go
    range.addEventListener('change', jump);
    return () => {
      EVENTS.forEach((event) => video.removeEventListener(event, refresh));
      range.removeEventListener('change', jump);
    };
  }, []);

  const video = videoRef.current;
  const duration = video?.duration || 0;
  const time = dragged ?? video?.currentTime ?? 0;
  let loaded = 0;
  for (let i = 0; i < (video?.buffered.length ?? 0); i += 1)
    if (video!.buffered.start(i) <= time) loaded = video!.buffered.end(i);
  const part = (seconds: number) =>
    duration ? Math.min(1, seconds / duration) : 0;

  return (
    <div className="timeline">
      <span>{formatTime(time)}</span>
      <div
        className="track"
        onPointerMove={({ clientX, currentTarget }) => {
          const { left, width } = currentTarget.getBoundingClientRect();
          const at = (clientX - left - THUMB / 2) / (width - THUMB);
          setPointed(Math.min(1, Math.max(0, at)) * duration);
        }}
        onPointerLeave={() => setPointed(null)}
      >
        <input
          ref={rangeRef}
          className="slider"
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={time}
          disabled={!duration}
          aria-label={t('Position in the episode')}
          aria-valuetext={`${formatTime(time)} / ${formatTime(duration)}`}
          style={
            {
              '--at': part(time),
              '--loaded': part(Math.max(loaded, time)),
            } as React.CSSProperties
          }
          onChange={({ target }) => setDragged(Number(target.value))}
        />
        {duration > 0 &&
          parts.map(({ skipId, interval: { startTime, endTime } }) => (
            <span
              key={skipId}
              className="part"
              style={
                {
                  '--from': part(startTime),
                  '--size': part(endTime - startTime),
                } as React.CSSProperties
              }
            />
          ))}
        {pointed !== null && duration > 0 && (
          <span
            className="bubble"
            style={{ '--from': part(pointed) } as React.CSSProperties}
          >
            {formatTime(pointed)}
          </span>
        )}
      </div>
      <button
        type="button"
        title={t(showTotal ? 'Show the time left' : 'Show the duration')}
        onClick={() => {
          setShowTotal(!showTotal);
          STORE.set('show_duration', !showTotal);
        }}
      >
        {showTotal
          ? formatTime(duration)
          : `-${formatTime(Math.max(0, duration - time))}`}
      </button>
    </div>
  );
};

export default Timeline;
