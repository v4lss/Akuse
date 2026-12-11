import './styles/Slideshow.css';

import { ISource } from '@consumet/extensions';
import { faArrowUpRightFromSquare, faPlay } from '@fortawesome/free-solid-svg-icons';
import axios from 'axios';
import DOMPurify from 'dompurify';
import React, { useEffect, useState } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import Skeleton from 'react-loading-skeleton';

import { EPISODES_INFO_URL } from '../../constants/utils';
import Store from 'electron-store';

import { getSourceFromProvider } from '../../modules/providers/api';
import { findFirstMatch } from '../../modules/latinoAvailability';
import { Audio, getSavedAudio, sourceFor } from '../../modules/sourceOverride';
import {
  capitalizeFirstLetter,
  getAvailableEpisodes,
  getParsedSeasonYear,
  getTitle,
  parseDescription,
} from '../../modules/utils';
import { ListAnimeData } from '../../types/anilistAPITypes';
import { EpisodeInfo } from '../../types/types';
import { ButtonMain } from './Buttons';
import AnimeModal from './modals/AnimeModal';
import AutomaticProviderSearchModal from './modals/AutomaticProviderSearchModal';
import VideoPlayer from './player/VideoPlayer';
import { getLanguage, t } from '../../modules/i18n';
import {
  getSpanishSynopsis,
  translateEpisodeSummaries,
} from '../../modules/spanishInfo';

interface SlideProps {
  listAnimeData: ListAnimeData;
  index: number;
  isVisible: boolean;
}

const STORE = new Store();

const Slide: React.FC<SlideProps> = ({ listAnimeData, index, isVisible }) => {
  const style = getComputedStyle(document.body);

  const [playerIVideo, setPlayerISource] = useState<ISource | null>(null);
  const [showPlayer, setShowPlayer] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [episodesInfo, setEpisodesInfo] = useState<EpisodeInfo[]>();
  const [spanishSynopsis, setSpanishSynopsis] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    if (getLanguage() === 'es')
      getSpanishSynopsis(listAnimeData.media).then((synopsis) => {
        if (!cancelled) setSpanishSynopsis(synopsis);
      });
    return () => {
      cancelled = true;
    };
  }, [listAnimeData.media.id]);

  // before player: search provider matching
  const [showAutomaticProviderSerchModal, setShowAutomaticProviderSerchModal] =
    useState<boolean>(false);

  // whether the modal is shown or not
  const [showModal, setShowModal] = useState<boolean>(false);
  // whether the modal has been opened at least once (used to fetch episodes info only once when opening it)
  const [hasModalBeenShowed, setHasModalBeenShowed] = useState<boolean>(false);

  const [shadowAnimationClasses, setShadowAnimationClasses] =
    useState<string>('');
  const [contentAnimationClasses, setContentAnimationClasses] =
    useState<string>('show-slideshow-content');
  const [bannerAnimationClasses, setBannerAnimationClasses] = useState<string>(
    'dwindle-slideshow-banner',
  );
  const [isFirstActivation, setIsFirstActivation] = useState(true);

  // smoother transitions between slides
  useEffect(() => {
    if (isVisible && !isFirstActivation) {
      setShadowAnimationClasses('show-slide-opacity');

      setTimeout(() => {
        setContentAnimationClasses('show-slideshow-content');
        setBannerAnimationClasses('dwindle-slideshow-banner');
      }, 500);
    } else if (!isVisible) {
      setShadowAnimationClasses('show-slide-opacity hide-opacity-long');
      setTimeout(() => {
        setShadowAnimationClasses('hide-opacity-long');
      }, 400);

      setContentAnimationClasses('hide-slideshow-content');
      setBannerAnimationClasses('enlarge-slideshow-banner');
    }

    setIsFirstActivation(false);
  }, [isVisible]);

  const fetchEpisodesInfo = async () => {
    axios
      .get(`${EPISODES_INFO_URL}${listAnimeData.media.id}`)
      .then((data) => {
        if (data.data && data.data.episodes) {
          setEpisodesInfo(data.data.episodes);
          translateEpisodeSummaries(listAnimeData.media.id!, data.data.episodes, (first) =>
            setEpisodesInfo(first as unknown as EpisodeInfo[]),
          )
            .then((spanish) => setEpisodesInfo(spanish as unknown as EpisodeInfo[]))
            .catch(() => {});
        }
      })
      .catch(() => {});
  };

  // play episode 1 right away: Latin Spanish dub when the series has it,
  // otherwise Spanish subtitles (the search window only if neither finds it)
  const searchMatch = async () => {
    const adult = !!listAnimeData.media.isAdult;
    const order: Audio[] = getSavedAudio(listAnimeData.media.id!) === 'SUB'
      || STORE.get('source_flag') === 'ANIMEAV1_SUB'
      ? ['SUB', 'LATINO']
      : ['LATINO', 'SUB'];
    setShowPlayer(true);
    setLoading(true);
    const found = await findFirstMatch(
      listAnimeData,
      order.map((audio) => sourceFor(audio, adult)),
    );
    if (found) {
      playEpisode(found.match.id, found.source);
      return;
    }
    setLoading(false);
    setShowPlayer(false);
    setShowAutomaticProviderSerchModal(true);
  };

  const playEpisode = async (providerAnimeId: string, source?: string) => {
    setShowPlayer(true);
    setLoading(true);

    await fetchEpisodesInfo();
    await getSourceFromProvider(providerAnimeId, 1, source).then(
      (video) => {
        if (!video) {
          setLoading(false);
          return;
        }
        setPlayerISource(video);
        setLoading(false);
      },
    );
  };

  const handleChangeLoading = (value: boolean) => {
    setLoading(value);
  };

  return (
    <>
      <AutomaticProviderSearchModal
        show={showAutomaticProviderSerchModal}
        onClose={() => {
          setShowAutomaticProviderSerchModal(false);
        }}
        listAnimeData={listAnimeData}
        episode={1}
        onPlay={playEpisode}
      />

      {showPlayer && (
        <VideoPlayer
          source={playerIVideo}
          listAnimeData={listAnimeData}
          episodesInfo={episodesInfo}
          animeEpisodeNumber={1}
          show={showPlayer}
          loading={loading}
          onLocalProgressChange={() => {}} // no need to local update anything in slideshow
          onChangeLoading={handleChangeLoading}
          onClose={() => {
            setShowPlayer(false);
          }}
        />
      )}
      {listAnimeData && hasModalBeenShowed && (
        <AnimeModal
          listAnimeData={listAnimeData}
          show={showModal}
          onClose={() => setShowModal(false)}
        />
      )}
      <div className="slide">
        <div
          className={`shadow-overlay ${shadowAnimationClasses}`}
          // style={{ display: isVisible ? 'block' : 'none' }}
        >
          <div
            className={`content ${contentAnimationClasses}`}
            // className={`content ${isVisible ? 'show-slideshow-content' : 'hide-slideshow-content'}`}
          >
            <div className="anime-info">
              <div className="anime-format">{listAnimeData.media.format}</div>
              <div className="bullet">•</div>
              <div className="anime-year">
                {t(capitalizeFirstLetter(listAnimeData.media.season ?? '?'))}{' '}
                {getParsedSeasonYear(listAnimeData.media)}
              </div>
              <div className="bullet">•</div>
              <div className="anime-episodes">
                {getAvailableEpisodes(listAnimeData.media)} {t('Episodes')}
              </div>
            </div>
            <div className="anime-title">{getTitle(listAnimeData.media)}</div>
            <div
              className="anime-description"
              dangerouslySetInnerHTML={{
                __html: DOMPurify.sanitize(
                  spanishSynopsis
                    ? spanishSynopsis.replace(/\n/g, '<br>')
                    : parseDescription(listAnimeData.media.description ?? ''),
                ),
              }}
            ></div>
            <div className="buttons">
              <ButtonMain
                text={t("Watch now")}
                icon={faPlay}
                tint="primary"
                shadow
                onClick={searchMatch}
              />
              <ButtonMain
                text={t("More info")}
                icon={faArrowUpRightFromSquare}
                tint="empty"
                shadow
                onClick={() => {
                  setShowModal(true);
                  if (!hasModalBeenShowed) setHasModalBeenShowed(true);
                }}
              />
              {/* <IsInListButton listAnimeData={listAnimeData} /> */}
            </div>
          </div>
        </div>
        <img
          key={index}
          src={listAnimeData.media.bannerImage}
          alt={`Slide ${index}`}
          className={
            bannerAnimationClasses
            // isVisible ? 'dwindle-slideshow-banner' : 'enlarge-slideshow-banner'
          }
        />
      </div>
      <Toaster />
    </>
  );
};

interface SlideshowProps {
  listAnimeData?: ListAnimeData[];
  maxAmount?: number;
}

const Slideshow: React.FC<SlideshowProps> = ({
  listAnimeData,
  maxAmount = 5,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  const [animeData, setAnimeData] = useState<ListAnimeData[] | undefined>();

  useEffect(() => {
    setAnimeData(
      listAnimeData
        ?.filter((animeData) => animeData?.media.bannerImage)
        ?.filter((animeData) => !animeData.media.mediaListEntry)
        .slice(0, maxAmount),
    );
  }, [listAnimeData]);

  useEffect(() => {
    const intervalId = setInterval(goToNext, 12500);

    return () => clearInterval(intervalId);
  }, [animeData, currentIndex]);

  const goToPrevious = () => {
    if (!animeData) return;
    const newIndex =
      currentIndex === 0 ? animeData.length - 1 : currentIndex - 1;
    setCurrentIndex(newIndex);
  };

  const goToNext = () => {
    if (!animeData) return;
    const newIndex =
      currentIndex === animeData.length - 1 ? 0 : currentIndex + 1;
    setCurrentIndex(newIndex);
  };

  const goToIndex = (index: number) => {
    setCurrentIndex(index);
  };

  if (listAnimeData?.length === 0) return null;

  return (
    <>
      {/* <h1>Discover</h1> */}
      {listAnimeData ? (
        <div className="slideshow-container">
          <div className="slideshow-viewport">
          <div
            className="slideshow-wrapper show-opacity"
            style={{ transform: `translateX(-${currentIndex * 100}%)` }}
          >
            {animeData &&
              animeData.map((listAnimeData, index) => (
                <Slide
                  key={index}
                  listAnimeData={listAnimeData}
                  index={index}
                  isVisible={index === currentIndex}
                />
              ))}
          </div>
          </div>
          <div className="dot-container">
            {animeData &&
              animeData.map((_, index) => (
                <button
                  type="button"
                  key={index}
                  className={index === currentIndex ? 'dot active' : 'dot'}
                  aria-label={t('Slide {n}', { n: index + 1 })}
                  aria-current={index === currentIndex}
                  onClick={() => goToIndex(index)}
                />
              ))}
          </div>
        </div>
      ) : (
        <div style={{ marginBottom: 25 }}>
          <Skeleton className="slideshow-container" />
        </div>
      )}
    </>
  );
};

export default Slideshow;
