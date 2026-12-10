import 'react-activity/dist/Dots.css';

import {
  faBookmark,
  faCircleCheck,
  faCircleDot,
  faClock,
} from '@fortawesome/free-regular-svg-icons';
import {
  faBookmark as faBookmarkSolid,
  faBan,
  faCheck,
  faChevronDown,
  faChevronUp,
  faFilm,
  faHourglass,
  faPlay,
  faRotate,
  faStopwatch,
  faXmark,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import DOMPurify from 'dompurify';
import React, { useContext, useEffect, useRef, useState } from 'react';

import {
  deleteAnimeFromList,
  updateAnimeFromList,
} from '../../../modules/anilist/anilistApi';
import {
  getAvailableEpisodes,
  getEpisodes,
  getParsedFormat,
  getParsedStatus,
  getProgress,
  getTimeUntilAiring,
  parseDescription,
} from '../../../modules/utils';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import {
  MediaListStatus,
  MediaStatus,
} from '../../../types/anilistGraphQLTypes';
import { AuthContext } from '../../App';
import { ButtonCircle, ButtonMain } from '../Buttons';
import { stat } from 'fs';
import Store from 'electron-store';
import { getLanguage, t } from '../../../modules/i18n';
import { getSpanishSynopsis } from '../../../modules/spanishInfo';
import { getListEntry, setListEntry } from '../../../modules/listStatus';

const store = new Store();

export const AnimeModalStatus: React.FC<{
  status: MediaStatus | undefined;
}> = ({ status }) => {
  const style = getComputedStyle(document.body);
  const parsedStatus = getParsedStatus(status);

  return (
    <>
      {status === 'FINISHED' && (
        <li>
          <FontAwesomeIcon
            className="i"
            icon={faCircleCheck}
            style={{ marginRight: 7 }}
          />
          {parsedStatus}
        </li>
      )}
      {status === 'RELEASING' && (
        <li style={{ color: style.getPropertyValue('--color-success') }}>
          <FontAwesomeIcon
            className="i"
            icon={faCircleDot}
            style={{ marginRight: 7 }}
          />
          {parsedStatus}
        </li>
      )}
      {status === 'NOT_YET_RELEASED' && (
        <li style={{ color: style.getPropertyValue('--color-alert') }}>
          <FontAwesomeIcon
            className="i"
            icon={faClock}
            style={{ marginRight: 7 }}
          />
          {parsedStatus}
        </li>
      )}
      {(status === 'CANCELLED' || status === 'HIATUS') && (
        <li style={{ color: style.getPropertyValue('--color-warning') }}>
          <FontAwesomeIcon
            className="i"
            icon={faBan}
            style={{ marginRight: 7 }}
          />
          {parsedStatus}
        </li>
      )}
    </>
  );
};

export const AnimeModalGenres: React.FC<{
  genres: string[];
}> = ({ genres }) => {
  return (
    <p className="additional-info">
      {t('Genres: ')}
      {genres?.map((genre, index) => (
        <span key={index}>
          {t(genre)}
          {genres?.length! - 1 !== index && ', '}
        </span>
      ))}
    </p>
  );
};

export const AnimeModalOtherTitles: React.FC<{
  synonyms: string[];
}> = ({ synonyms }) => {
  return (
    <p className="additional-info">
      {synonyms.length !== 0 && t('Other titles: ')}
      {synonyms?.map((title, index) => (
        <span key={index}>
          {title}
          {synonyms?.length! - 1 !== index && ', '}
        </span>
      ))}
    </p>
  );
};

export const AnimeModalEpisodes: React.FC<{
  listAnimeData: ListAnimeData;
}> = ({ listAnimeData }) => {
  const format = getParsedFormat(listAnimeData.media.format);
  const duration = listAnimeData.media.duration;
  const status = getParsedStatus(listAnimeData.media.status);
  const availableEpisodes = getAvailableEpisodes(listAnimeData.media);
  const episodes = getEpisodes(listAnimeData.media);

  return (
    <li>
      {listAnimeData.media.format === 'MOVIE' ? (
        <>
          <FontAwesomeIcon
            className="i"
            icon={faStopwatch}
            style={{ marginRight: 7 }}
          />
          {duration} {t('Minutes')}
        </>
      ) : (
        <>
          <FontAwesomeIcon
            className="i"
            icon={faFilm}
            style={{ marginRight: 7 }}
          />
          {availableEpisodes || '?'}{' '}
          {listAnimeData.media.status === 'RELEASING' &&
            ` / ${episodes || '?'}`}{' '}
          {t('Episodes')}
        </>
      )}
    </li>
  );
};

export const AnimeModalDescription: React.FC<{
  listAnimeData: ListAnimeData;
}> = ({ listAnimeData }) => {
  const descriptionRef = useRef<HTMLDivElement>(null);

  const [fullText, setFullText] = useState<boolean>(false);
  const [ellipsis, setEllpisis] = useState<boolean>(false);
  const [spanishSynopsis, setSpanishSynopsis] = useState<string | null>(
    null,
  );

  // AniList only has English descriptions: use AnimeAV1's Spanish synopsis
  useEffect(() => {
    let cancelled = false;
    setSpanishSynopsis(null);
    if (getLanguage() === 'es')
      getSpanishSynopsis(listAnimeData.media, true).then((synopsis) => {
        if (!cancelled) setSpanishSynopsis(synopsis);
      });
    return () => {
      cancelled = true;
    };
  }, [listAnimeData.media.id]);

  const handleToggleFullText = () => {
    setFullText(!fullText);
  };

  const isEllipsisActive = () =>
    descriptionRef.current?.scrollHeight! >
    descriptionRef.current?.clientHeight!;

  useEffect(() => {
    setTimeout(() => {
      isEllipsisActive();
    }, 100);
  });

  return (
    <>
      <div
        ref={descriptionRef}
        className={`description ${fullText ? '' : 'cropped'}`}
        onClick={handleToggleFullText}
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(
            spanishSynopsis
              ? spanishSynopsis.replace(/\n/g, '<br>')
              : listAnimeData.media.description?.trim()
                ? parseDescription(listAnimeData.media.description)
                : `<i>${t('No description available.')}</i>`,
          ),
        }}
      ></div>
      <span></span>
      <span
        // className="show-more show-element"
        className={`show-more ${ellipsis ? 'show-element' : ''}`}
        onClick={handleToggleFullText}
      >
        {fullText ? (
          <>
            <FontAwesomeIcon
              className="i"
              icon={faChevronUp}
              style={{ marginRight: 7 }}
            />
            {t("Show less")}
          </>
        ) : (
          <>
            <FontAwesomeIcon
              className="i"
              icon={faChevronDown}
              style={{ marginRight: 7 }}
            />
            {t("Show more")}
          </>
        )}
      </span>
    </>
  );
};

export const AnimeModalWatchButtons: React.FC<{
  listAnimeData: ListAnimeData;
  localProgress?: number;
  onPlay: (episode: number) => void;
  loading: boolean;
  /** when set, watching is not possible: show this text instead */
  unavailableText?: string;
}> = ({
  listAnimeData,
  localProgress,
  onPlay,
  loading = false,
  unavailableText,
}) => {
  const logged = useContext(AuthContext);

  const [progress, setProgress] = useState<number | undefined>(
    getProgress(listAnimeData.media),
  );

  const mediaId = listAnimeData.media.id!;
  const [listStatus, setListStatus] = useState<MediaListStatus | undefined>(
    () =>
      (getListEntry(mediaId) ?? listAnimeData.media.mediaListEntry)?.status,
  );

  // const progress = getProgress(listAnimeData.media);
  const episodes = getEpisodes(listAnimeData.media);
  const availableEpisodes = getAvailableEpisodes(listAnimeData.media);
  const timeUntilAiring = getTimeUntilAiring(listAnimeData.media);

  useEffect(() => {
    if (localProgress) setProgress(localProgress);
  }, [localProgress]);

  const handleListStatusChange = (
    status: MediaListStatus | undefined,
    id?: number,
  ) => {
    setListStatus(status);
    setListEntry(mediaId, {
      status,
      id: id ?? getListEntry(mediaId)?.id ?? listAnimeData.media.mediaListEntry?.id,
    });
  };

  const unavailableButton = unavailableText ? (
    <ButtonMain
      text={unavailableText}
      icon={faBan}
      tint="light"
      shadow
      disabled
    />
  ) : null;

  return logged ? (
    <div className="watch-buttons">
      {unavailableButton}
      {!unavailableButton && listAnimeData.media.status !== 'NOT_YET_RELEASED' && (
        <>
          {progress === 0 && (
            <ButtonMain
              text={t("Watch now")}
              icon={faPlay}
              tint="light"
              shadow
              onClick={() => onPlay(1)}
            />
          )}

          {progress === availableEpisodes && timeUntilAiring ? (
            <ButtonMain
              text={`${timeUntilAiring.days}d ${timeUntilAiring.hours}h ${timeUntilAiring.minutes}m`}
              icon={faHourglass}
              tint="light"
              shadow
              disabled
            />
          ) : (
            progress === episodes && (
              <ButtonMain
                text={t("Watch again")}
                icon={faRotate}
                tint="light"
                shadow
                onClick={() => onPlay(1)}
              />
            )
          )}

          {progress !== 0 &&
            progress !== episodes &&
            progress !== availableEpisodes && (
              <ButtonMain
                text={t('Resume from Ep. {n}', { n: progress! + 1 })}
                icon={faPlay}
                tint="light"
                shadow
                onClick={() => onPlay(progress! + 1)}
              />
            )}
        </>
      )}

      {listStatus === 'CURRENT' || listStatus === 'REPEATING' ? (
        <RemoveButton
          listAnimeData={listAnimeData}
          listStatus={listStatus}
          onListStatusChange={handleListStatusChange}
        />
      ) : (
        <IsInListButton
          listAnimeData={listAnimeData}
          listStatus={listStatus}
          onListStatusChange={handleListStatusChange}
        />
      )}
    </div>
  ) : (
    <div className="watch-buttons">
      {unavailableButton ?? (
        <ButtonMain
          text={t('Watch now')}
          icon={faPlay}
          tint="light"
          shadow
          onClick={() => onPlay(1)}
        />
      )}
    </div>
  );
};

export const IsInListButton: React.FC<{
  listAnimeData: ListAnimeData;
  listStatus?: MediaListStatus | undefined;
  onListStatusChange: (status: MediaListStatus | undefined, id?: number) => void;
}> = ({ listAnimeData, listStatus, onListStatusChange }) => {
  const mediaId = listAnimeData.media.id!;
  // shown from the status the parent keeps, so it stays right on reopen
  const inList = listStatus === 'PLANNING';

  const removeFromList = () => {
    const listId =
      getListEntry(mediaId)?.id ?? listAnimeData.media.mediaListEntry?.id;
    deleteAnimeFromList(listId).then((deleted) => {
      if (deleted) onListStatusChange(undefined);
    });
  };

  const addToList = () => {
    updateAnimeFromList(mediaId, 'PLANNING').then((id) => {
      if (id) onListStatusChange('PLANNING', id);
    });
  };

  return (
    <ButtonCircle
      icon={inList ? faBookmarkSolid : faBookmark}
      tint="empty"
      shadow
      tooltipText={inList ? t('Remove from list') : t('Add to list')}
      onClick={inList ? removeFromList : addToList}
    />
  );
};

export const RemoveButton: React.FC<{
  listAnimeData: ListAnimeData;
  listStatus?: MediaListStatus | undefined;
  onListStatusChange: (status: MediaListStatus | undefined) => void;
}> = ({ listAnimeData, listStatus, onListStatusChange }) => {
  const markAsCompleted = () => {
    updateAnimeFromList(listAnimeData.media.id, 'COMPLETED').then((data) => {
      if (data) {
        onListStatusChange('COMPLETED');
      }
    });
  };

  const markAsDropped = () => {
    updateAnimeFromList(listAnimeData.media.id, 'DROPPED').then((data) => {
      if (data) {
        onListStatusChange('DROPPED');
      }
    });
  };

  return (
    <ButtonCircle
      icon={faXmark}
      tint="empty"
      hoverButtons={[
        { icon: faCheck, text: t("Completed"), action: markAsCompleted },
        { icon: faTrash, text: t("Dropped"), action: markAsDropped },
      ]}
      shadow
    />
  );
};
