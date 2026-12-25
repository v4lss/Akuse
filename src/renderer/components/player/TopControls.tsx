import 'react-activity/dist/Dots.css';

import { ISubtitle, IVideo } from '@consumet/extensions';
import {
  faAngleLeft,
  faCompress,
  faExpand,
  faUpRightFromSquare,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Hls from 'hls.js';
import { useEffect, useRef, useState } from 'react';

import { ListAnimeData } from '../../../types/anilistAPITypes';
import { EpisodeInfo } from '../../../types/types';
import VideoEpisodesChange from './VideoEpisodesChange';
import VideoSettings from './VideoSettings';
import { t } from '../../../modules/i18n';
import { getTitle } from '../../../modules/utils';

interface TopControlsProps {
  videoRef: React.RefObject<HTMLVideoElement>;
  hls?: Hls;
  getQualities: () => Promise<IVideo[]>;
  onQualityChange: (video: IVideo) => void;
  listAnimeData: ListAnimeData;
  episodesInfo?: EpisodeInfo[];
  episodeNumber: number;
  episodeTitle: string;
  showPreviousEpisodeButton: boolean;
  fullscreen: boolean;
  subtitleTracks?: ISubtitle[];
  onSubtitleTrack: (track: ISubtitle) => void;
  onFullScreentoggle: () => void;
  onPiPToggle: () => void;
  onChangeEpisode: (
    episode: number | null,
    reloadAtPreviousTime?: boolean,
  ) => Promise<boolean>;
  onExit: () => void;
  onClick?: (event: any) => void;
  onDblClick?: (event: any) => void;
  onDropdownToggle: (isDropdownOpen: boolean) => void;
}

/** settings, episodes, picture-in-picture and fullscreen buttons */
export const PlayerMenuButtons: React.FC<
  Omit<TopControlsProps, 'onExit' | 'onClick' | 'onDblClick' | 'episodeTitle'>
> = ({
  videoRef,
  hls,
  getQualities,
  onQualityChange,
  listAnimeData,
  episodesInfo,
  episodeNumber,
  showPreviousEpisodeButton,
  fullscreen,
  onFullScreentoggle,
  onPiPToggle,
  onChangeEpisode,
  onDropdownToggle,
  subtitleTracks,
  onSubtitleTrack,
}) => {
  const settingsRef = useRef<HTMLDivElement>(null);

  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [showEpisodesChange, setShowEpisodesChange] = useState<boolean>(false);

  useEffect(() => {
    onDropdownToggle(showSettings || showEpisodesChange);
  }, [showSettings, showEpisodesChange]);

  const closeOthers = () => {
    setShowSettings(false);
    setShowEpisodesChange(false);
    if (videoRef.current) videoRef.current.focus();
  };

  return (
    <div className="player-menu">
      <VideoSettings
        show={showSettings}
        subtitleTracks={subtitleTracks?.filter(
          (value) =>
            value.lang &&
            value.lang !== 'Thumbnails' &&
            value.lang !== 'thumbnails',
        )}
        videoRef={videoRef}
        ref={settingsRef}
        hls={hls}
        getQualities={getQualities}
        onQualityChange={onQualityChange}
        onSubtitleTrack={onSubtitleTrack}
        onShow={(show) => {
          closeOthers();
          setShowSettings(show);
        }}
        onChangeEpisode={onChangeEpisode}
      />
      {listAnimeData.media.format !== 'MOVIE' && (
        <VideoEpisodesChange
          show={showEpisodesChange}
          onShow={(show) => {
            closeOthers();
            setShowEpisodesChange(show);
          }}
          listAnimeData={listAnimeData}
          episodeNumber={episodeNumber}
          episodesInfo={episodesInfo}
          showPreviousEpisodeButton={showPreviousEpisodeButton}
          onChangeEpisode={onChangeEpisode}
        />
      )}
      <button className="b-player" onClick={onPiPToggle}>
        <div className="tooltip">
          <FontAwesomeIcon className="i" icon={faUpRightFromSquare} />
          <span className="tooltip-text">{t('Picture-in-Picture')}</span>
        </div>
      </button>
      <button className="b-player fullscreen" onClick={onFullScreentoggle}>
        <div className="tooltip">
          <FontAwesomeIcon
            className="i"
            icon={fullscreen ? faCompress : faExpand}
          />
          {
            <span className="tooltip-text">
              {fullscreen ? t('Exit Fullscreen') : t('Enter Fullscreen')}
            </span>
          }
        </div>
      </button>
    </div>
  );
};

/** anime title and episode (click: back to the anime page) */
const TopControls: React.FC<
  Pick<
    TopControlsProps,
    | 'listAnimeData'
    | 'episodeNumber'
    | 'episodeTitle'
    | 'onExit'
    | 'onClick'
    | 'onDblClick'
  >
> = ({
  listAnimeData,
  episodeNumber,
  episodeTitle,
  onExit,
  onClick,
  onDblClick,
}) => (
  <div className="up-controls" onClick={onClick} onDoubleClick={onDblClick}>
    <div className="left">
      <div className="info exit-video" onClick={onExit}>
        <span className="title">{getTitle(listAnimeData.media)}</span>
        <span className="back">
          <FontAwesomeIcon className="i" icon={faAngleLeft} />
          <span className="episode">
            {`${t('Ep. {n}', { n: episodeNumber })} - ${episodeTitle}`}
          </span>
        </span>
      </div>
    </div>
  </div>
);

export default TopControls;
