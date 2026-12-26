import './styles/AnimeEntry.css';

import { faBookmark, faPlay } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useContext } from 'react';

import { getAnimeHistory } from '../../modules/history';
import { t } from '../../modules/i18n';
import { checkAdultDub } from '../../modules/latinoAvailability';
import {
  getAvailableEpisodes,
  getParsedFormat,
  getTitle,
  isSingle,
} from '../../modules/utils';
import { nextEpisode } from '../../modules/watching';
import { ListAnimeData } from '../../types/anilistAPITypes';
import { Media } from '../../types/anilistGraphQLTypes';
import useMarks from '../hooks/useMarks';
import { OpenAnimeContext } from '../openAnime';
import Strip from './Strip';

/** what an anime is, in one line: "2024 · 12 episodios", "Película · 2019" */
export const cardInfo = (media: Media) => {
  const episodes = getAvailableEpisodes(media);
  return [
    isSingle(media) && getParsedFormat(media.format),
    media.seasonYear ?? media.startDate?.year,
    media.status === 'NOT_YET_RELEASED'
      ? t('Unreleased')
      : !isSingle(media) &&
        episodes &&
        t(episodes === 1 ? '1 episode' : '{n} episodes', { n: episodes }),
  ]
    .filter(Boolean)
    .join(' · ');
};

const AnimeEntry: React.FC<{
  /** without it the card is still on its way */
  listAnimeData?: ListAnimeData;
  /** the line under the title */
  info?: string;
}> = ({ listAnimeData, info }) => {
  const openAnime = useContext(OpenAnimeContext);
  const media = listAnimeData?.media;
  const marks = useMarks(media);

  if (!media)
    return (
      <div className="card" aria-hidden="true">
        <span className="picture loading-block" />
        <span className="loading-block line" />
        <span className="loading-block line short" />
      </div>
    );

  const title = getTitle(media);
  const play = () => {
    const next = nextEpisode(
      media,
      getAnimeHistory(media.id!)?.history,
      marks.watched,
    );
    // the next one is not out yet: its page says when
    openAnime(
      listAnimeData,
      next?.aired === false ? undefined : (next?.episode ?? 1),
    );
  };

  return (
    <div className="card">
      <button
        type="button"
        className="open"
        onClick={() => openAnime(listAnimeData)}
      >
        <span className="picture">
          <img
            src={media.coverImage?.large}
            alt=""
            width={230}
            height={322}
            loading="lazy"
            // lazy: it loads when the card is about to be seen
            onLoad={() => checkAdultDub(media)}
          />
          {marks.latino && <span className="tag">Latino</span>}
          {marks.saved && (
            <span className="tag saved">
              <FontAwesomeIcon icon={faBookmark} aria-hidden="true" />
              <span className="hidden-text">{t('In your list')}</span>
            </span>
          )}
          <Strip
            watched={marks.watched}
            total={media.episodes ?? getAvailableEpisodes(media)}
          />
        </span>
        <span className="title">{title}</span>
        <span className="info">
          {/* on a narrow card a number stays with its words: "Episodio 12" */}
          {(info ?? cardInfo(media)).replace(
            /(?<=\d) (?!·)|(?<!·) (?=\d)/g,
            '\u00a0',
          )}
        </span>
      </button>
      {media.status !== 'NOT_YET_RELEASED' && (
        <span className="corner">
          <button
            type="button"
            className="play"
            aria-label={`${t('Watch')}: ${title}`}
            onClick={play}
          >
            <FontAwesomeIcon icon={faPlay} aria-hidden="true" />
          </button>
        </span>
      )}
    </div>
  );
};

export default AnimeEntry;
