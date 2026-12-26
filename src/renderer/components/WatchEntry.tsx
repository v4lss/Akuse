import { faPlay } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { t } from '../../modules/i18n';
import { getTitle } from '../../modules/utils';
import { Media } from '../../types/anilistGraphQLTypes';

/** an anime of the tray: the picture puts it on the scene, the drop plays it */
const WatchEntry: React.FC<{
  /** without it the card is still on its way */
  media?: Media;
  picture?: string;
  info?: string;
  /** part of the episode already watched, from 0 to 1 */
  seen?: number;
  chosen?: boolean;
  onChoose?: () => void;
  onPlay?: () => void;
}> = ({ media, picture, info, seen, chosen, onChoose, onPlay }) => {
  if (!media)
    return (
      <div className="card still" aria-hidden="true">
        <span className="picture loading-block" />
        <span className="loading-block line" />
        <span className="loading-block line short" />
      </div>
    );

  const title = getTitle(media);
  return (
    <div className="card still">
      <button
        type="button"
        className="open"
        aria-pressed={chosen}
        onClick={onChoose}
      >
        <span className="picture">
          <img src={picture} alt="" width={400} height={225} loading="lazy" />
          {!!seen && (
            <span
              className="strip long"
              style={{ '--done': seen, '--total': 1 } as React.CSSProperties}
            />
          )}
        </span>
        <span className="title">{title}</span>
        <span className="info">{info}</span>
      </button>
      {onPlay && (
        <span className="corner">
          <button
            type="button"
            className="play"
            aria-label={`${t('Watch')}: ${title}, ${info}`}
            onClick={onPlay}
          >
            <FontAwesomeIcon icon={faPlay} aria-hidden="true" />
          </button>
        </span>
      )}
    </div>
  );
};

export default WatchEntry;
