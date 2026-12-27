import './styles/SongPlayer.css';

import { faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { ipcRenderer } from 'electron';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

import { getAnimeHistory, setAnimeHistory } from '../../../modules/history';
import { getLanguage, t } from '../../../modules/i18n';
import { mediaPresence, Playback } from '../../../modules/presence';
import { getTitle, getVideoId } from '../../../modules/utils';
import { updateListAfter, WATCHED } from '../../../modules/watching';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import useLayer from '../../hooks/useLayer';

const YOUTUBE = 'https://www.youtube-nocookie.com';
/** playerState of YouTube's player when the video is over */
const ENDED = 0;
/** the others that matter here */
const STATES: Record<number, Playback['state']> = { 1: 'playing', 2: 'paused' };

/** the video of a song: only YouTube has them, and its player brings its own controls */
const SongPlayer: React.FC<{
  anime: ListAnimeData;
  onClose: () => void;
}> = ({ anime, onClose }) => {
  const { media } = anime;
  const backRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  useLayer(true, onClose, true);

  useEffect(() => {
    backRef.current!.focus();
    window.android?.player(true, true);
    // YouTube's player can take seconds to answer
    ipcRenderer.send('update-presence', mediaPresence(media, 1));

    let [time, duration, rate] = [0, 0, 1];
    let counted = false;
    const listen = ({ source, data }: MessageEvent) => {
      if (source !== frameRef.current?.contentWindow) return;
      // each message only brings what changed
      const { info } = JSON.parse(data);
      time = info?.currentTime ?? time;
      duration = info?.duration || duration;
      rate = info?.playbackRate ?? rate;
      if (info?.playerState !== undefined)
        ipcRenderer.send(
          'update-presence',
          mediaPresence(media, 1, undefined, {
            state: STATES[info.playerState] ?? 'loading',
            time,
            duration,
            rate,
          }),
        );
      if (!counted && info?.currentTime / duration >= WATCHED) {
        counted = true;
        setAnimeHistory({
          data: getAnimeHistory(media.id!)?.data ?? anime,
          history: {
            1: { time: duration, duration, timestamp: Date.now() },
          },
        });
        updateListAfter(media, 1, true);
      }
      // YouTube would go on with its recommendations
      if (info?.playerState === ENDED) onClose();
    };
    window.addEventListener('message', listen);
    return () => {
      window.removeEventListener('message', listen);
      ipcRenderer.send('update-presence');
      window.android?.player(false, false);
    };
  }, []);

  return createPortal(
    <div className="song-player" role="region" aria-label={t('Player')}>
      <header>
        <button
          type="button"
          className="icon-button"
          aria-label={t('Back')}
          title={t('Back')}
          ref={backRef}
          onClick={onClose}
        >
          <FontAwesomeIcon icon={faArrowLeft} aria-hidden="true" />
        </button>
        <h1>{getTitle(media)}</h1>
      </header>
      <iframe
        ref={frameRef}
        src={`${YOUTUBE}/embed/${getVideoId(media)}?${new URLSearchParams({
          autoplay: '1',
          enablejsapi: '1',
          hl: getLanguage(),
          origin: window.location.origin,
          rel: '0',
        })}`}
        title={getTitle(media)}
        width={1280}
        height={720}
        allow="autoplay; encrypted-media; fullscreen"
        // without knowing who shows it, YouTube does not play it
        referrerPolicy="strict-origin-when-cross-origin"
        // it only tells how the video goes to who asks for it
        onLoad={({ currentTarget }) =>
          currentTarget.contentWindow!.postMessage(
            JSON.stringify({ event: 'listening' }),
            YOUTUBE,
          )
        }
      />
    </div>,
    document.getElementById('video-player-root')!,
  );
};

export default SongPlayer;
