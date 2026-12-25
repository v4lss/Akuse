import './styles/AnimeModal.css';

import { ISource } from '@consumet/extensions';
import { faCircleExclamation, faStar, faTv, faVolumeHigh, faVolumeXmark, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import axios from 'axios';
import Store from 'electron-store';
import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import toast, { Toaster } from 'react-hot-toast';

import { EPISODES_INFO_URL } from '../../../constants/utils';
import { translateEpisodeSummaries } from '../../../modules/spanishInfo';
import { getAnimeInfo } from '../../../modules/anilist/anilistApi';
import { getAnimeHistory, setAnimeHistory } from '../../../modules/history';
import { getSourceFromProvider } from '../../../modules/providers/api';
import {
  capitalizeFirstLetter,
  getParsedFormat,
  getParsedMeanScore,
  getParsedSeasonYear,
  getProgress,
  getTitle,
  getUrlByCoverType,
  relationsToListAnimeData,
} from '../../../modules/utils';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import { MediaFormat, MediaTypes, RelationTypes } from '../../../types/anilistGraphQLTypes';
import { EpisodeInfo } from '../../../types/types';
import AnimeSections from '../AnimeSections';
import { ButtonCircle } from '../Buttons';
import VideoPlayer from '../player/VideoPlayer';
import {
  AnimeModalDescription,
  AnimeModalEpisodes,
  AnimeModalGenres,
  AnimeModalOtherTitles,
  AnimeModalStatus,
  AnimeModalWatchButtons,
} from './AnimeModalElements';
import AutomaticProviderSearchModal from './AutomaticProviderSearchModal';
import EpisodesSection from './EpisodesSection';
import {
  checkAvailability,
  findMatch,
} from '../../../modules/latinoAvailability';
import {
  knownLatino,
  setLatinoConfirmed,
} from '../../../modules/latinoCatalog';
import {
  Audio,
  getActiveSource,
  getSavedAudio,
  saveAudio,
  setSourceOverride,
  sourceFor,
} from '../../../modules/sourceOverride';
import { ModalPage, ModalPageShadow } from './Modal';
import { t } from '../../../modules/i18n';

const modalsRoot = document.getElementById('modals-root');
const STORE = new Store();
const style = getComputedStyle(document.body);

interface AnimeModalProps {
  listAnimeData: ListAnimeData;
  show: boolean;
  onClose: () => void;
  ref?: React.RefObject<HTMLDivElement>;
}

const AnimeModal: React.FC<AnimeModalProps> = ({
  listAnimeData,
  show,
  onClose,
  ref,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const trailerRef = useRef<HTMLVideoElement>(null);

  // trailer
  // off: the trailer host (inv.tux.pizza) is dead, each page waited on it
  // without ever playing. shortcut: turn back on with a working host
  const [trailer, setTrailer] = useState<boolean>(false);
  const [trailerVolumeOn, setTrailerVolumeOn] = useState<boolean>(false);
  const [canRePlayTrailer, setCanRePlayTrailer] = useState<boolean>(false);

  // episodes info
  const [episodesInfoHasFetched, setEpisodesInfoHasFetched] =
    useState<boolean>(false);
  const [episodesInfo, setEpisodesInfo] = useState<EpisodeInfo[]>();

  // before player: search provider matching
  const [showAutomaticProviderSerchModal, setShowAutomaticProviderSerchModal] =
    useState<boolean>(false);

  // player
  const [showPlayer, setShowPlayer] = useState<boolean>(false);
  const [animeEpisodeNumber, setAnimeEpisodeNumber] = useState<number>(0);
  const [playerISource, setPlayerISource] = useState<ISource | null>(null);

  // other
  const [providerAnimeId, setProviderAnimeId] = useState<string>()
  const [localProgress, setLocalProgress] = useState<number>();
  const [alternativeBanner, setAlternativeBanner] = useState<string>();
  const [loading, setLoading] = useState<boolean>(false);
  const [relatedAnime, setRelatedAnime] = useState<ListAnimeData[]>();
  const [recommendedAnime, setRecommendedAnime] = useState<ListAnimeData[]>();
  const [lastFetchedId, setLastFetchedId] = useState<number>();
  const [onScreen, setOnScreen] = useState<boolean>(true);

  const updateListAnimeData = async () => {
    if (
      !listAnimeData.media?.relations ||
      !listAnimeData.media?.recommendations
    ) {
      if (lastFetchedId === listAnimeData.media.id) return;

      setLastFetchedId(listAnimeData.media.id);

      listAnimeData = {
        id: null,
        mediaId: null,
        progress: null,
        media: await getAnimeInfo(listAnimeData.media.id),
      };

      setLocalProgress(getProgress(listAnimeData.media));
    }
  };

  const getRecommendedAnime = () => {
    const nodes = listAnimeData.media.recommendations?.nodes;
    if (!nodes) return;
    setRecommendedAnime(
      nodes.map((value) => {
        return {
          id: null,
          mediaId: null,
          progress: null,
          media: value.mediaRecommendation,
        };
      }),
    );
  };

  const getRelatedAnime = () => {
    const edges = listAnimeData.media.relations?.edges;
    if (!edges) return;

    const list = edges
      .filter((value) => value.node.type === MediaTypes.Anime)
      .map((value) => {
        value.node.format =
          value.node.format?.substring(0, 2) === 'TV' ||
          value.relationType === RelationTypes.Sequel ||
          value.relationType === RelationTypes.Prequel ||
          value.relationType === RelationTypes.Alternative ||
          // value.relationType === RelationTypes.SideStory ||
          value.relationType === RelationTypes.Parent ||
          value.relationType === RelationTypes.SpinOff
            ? (value.relationType as MediaFormat)
            : value.node.format;

        return value;
      });

    setRelatedAnime(relationsToListAnimeData(list));
  };

  useEffect(() => {
    if (!episodesInfoHasFetched) fetchEpisodesInfo();
  }, []);

  useEffect(() => {
    if (show) {
      setData();
      (async () => {
        await updateListAnimeData();
        getRelatedAnime();
        getRecommendedAnime();
      })();
    }
  }, [show]);

  useEffect(() => {
    if (!showPlayer) {
      setPlayerISource(null);
    }
  }, [showPlayer]);

  useEffect(() => {
    if (!onScreen) return;
    try {
      if (show && trailerRef.current && canRePlayTrailer)
        trailerRef.current.play().catch(() => {});
      setTrailerVolumeOn(STORE.get('trailer_volume_on') as boolean);
    } catch (error) {
      console.log(error);
    }
  }, [show]);

  const closeModal = (updateSection: boolean = true) => {
    if (trailerRef.current) {
      trailerRef.current.pause();
      setTimeout(() => {
        if (trailerRef.current) trailerRef.current.currentTime = 0;
      }, 400);
    }

    // if (updateSection) ipcRenderer.send('update-section', 'history');

    onClose();
  };

  // close modal by clicking shadow area
  const handleClickOutside = (event: any) => {
    if (!onScreen) return;
    if (!modalRef.current?.contains(event.target as Node)) {
      closeModal();
    }
  };

  const setData = async () => {
    const animeId = listAnimeData.media.id as number;
    setLocalProgress(getProgress(listAnimeData.media));

    if (listAnimeData.media.nextAiringEpisode !== null) {
      const nextAiringEpisode = listAnimeData.media.nextAiringEpisode;
      if (nextAiringEpisode) {
        const currentTime = Date.now() / 1000;
        nextAiringEpisode.timeUntilAiring = nextAiringEpisode.airingAt
          ? nextAiringEpisode.airingAt - currentTime
          : nextAiringEpisode.timeUntilAiring;
        if (
          nextAiringEpisode.timeUntilAiring < 0 ||
          !nextAiringEpisode.airingAt
        ) {
          /* Not updated history entry. */
          const entry = getAnimeHistory(animeId);
          console.log(entry);
          if (entry) {
            listAnimeData.media = await getAnimeInfo(animeId);
            entry.data = listAnimeData;
            setAnimeHistory(entry);
          }
        }
      }
    }
  };

  const fetchEpisodesInfo = async () => {
    if (STORE.get('light_mode') as boolean) {
      setEpisodesInfoHasFetched(true);
      return;
    }

    axios
      .get(`${EPISODES_INFO_URL}${listAnimeData.media.id}`)
      .then((data) => {
        if (data.data && data.data.episodes) {
          setEpisodesInfo(data.data.episodes);
          // English first, Spanish summaries replace them when ready
          translateEpisodeSummaries(listAnimeData.media.id!, data.data.episodes, (first) =>
            setEpisodesInfo(first as unknown as EpisodeInfo[]),
          )
            .then((spanish) => setEpisodesInfo(spanish as unknown as EpisodeInfo[]))
            .catch(() => {});
        }
        data.data.images &&
          setAlternativeBanner(
            getUrlByCoverType(data.data.images, 'fanart') ?? undefined,
          );
        setEpisodesInfoHasFetched(true);
      })
      .catch(() => {
        setEpisodesInfoHasFetched(true);
      });
  };

  const handleTrailerPlay = () => {
    if (trailerRef.current) {
      trailerRef.current.volume = trailerVolumeOn ? 1 : 0;
    }
  };

  const handleTrailerLoad = () => {
    try {
      if (trailerRef.current) trailerRef.current.play().catch(() => {});
      setCanRePlayTrailer(true);
    } catch (error) {
      console.log(error);
    }
  };

  const handleTrailerError = () => {
    setTrailer(false);
  };

  const toggleTrailerVolume = () => {
    const volumeOn = !trailerVolumeOn;

    if (trailerRef.current) {
      trailerRef.current.volume = volumeOn ? 1 : 0;
      setTrailerVolumeOn(volumeOn);
      STORE.set('trailer_volume_on', volumeOn);
    }
  };

  // audio of this series: Latin Spanish dub or Spanish subtitles.
  // Latin Spanish when it exists (unless the user picked subtitles for it)
  const adult = !!listAnimeData.media.isAdult;
  const [audio, setAudio] = useState<Audio>('SUB');
  const startedRef = useRef(false);
  // 'unknown' shows both options; playing falls back to subtitles if needed
  const [latinoState, setLatinoState] = useState<
    'unknown' | 'available' | 'unavailable'
  >('unknown');

  const applyAudio = (value: Audio) => {
    setAudio(value);
    setSourceOverride(sourceFor(value, adult));
  };

  const chooseAudio = (value: Audio) => {
    applyAudio(value);
    saveAudio(listAnimeData.media.id!, value);
  };

  useEffect(() => {
    if (!show) return;
    const saved = getSavedAudio(listAnimeData.media.id!);
    const preferred: Audio =
      saved ?? (STORE.get('source_flag') === 'ANIMEAV1_SUB' ? 'SUB' : 'LATINO');

    if (listAnimeData.media.status === 'NOT_YET_RELEASED') {
      setLatinoState('unavailable');
      applyAudio('SUB');
      return () => setSourceOverride(null);
    }

    // answer at once from the catalog / past checks, then confirm it
    const known = adult ? null : knownLatino(listAnimeData.media);
    const settle = (available: boolean) => {
      setLatinoState(available ? 'available' : 'unavailable');
      // never switch the source under an episode already started
      if (!startedRef.current) applyAudio(available ? preferred : 'SUB');
    };
    startedRef.current = false;
    if (known === null) {
      setLatinoState('unknown');
      applyAudio(preferred);
    } else settle(known);

    let cancelled = false;
    checkAvailability(listAnimeData, sourceFor('LATINO', adult)).then(
      (available) => {
        // remember it for the "Latino" tag on the cards
        if (available && !adult) setLatinoConfirmed(listAnimeData.media.id!, true);
        if (!cancelled && available !== known) settle(available);
      },
    );
    return () => {
      cancelled = true;
      setSourceOverride(null);
    };
  }, [show, listAnimeData.media.id]);

  const isLatinoSource = () =>
    getActiveSource() === sourceFor('LATINO', adult);

  // the latest play request: closing the player or choosing another episode
  // while one loads must not open the old one later
  const playRequestRef = useRef(0);

  // episode clicked: find the series in the source and play it right away;
  // the search window only opens when the series is not found at all
  const searchMatch = async (episode: number) => {
    const request = ++playRequestRef.current;
    startedRef.current = true;
    setAnimeEpisodeNumber(episode);
    if (trailerRef.current) trailerRef.current.pause();
    setShowPlayer(true);
    setLoading(true);

    const match = await findMatch(listAnimeData, getActiveSource()).catch(
      () => null,
    );
    if (request !== playRequestRef.current) return;
    if (match) {
      playEpisode(match.id, episode);
      return;
    }
    if (isLatinoSource()) {
      applyAudio('SUB');
      searchMatch(episode);
      return;
    }
    setLoading(false);
    setShowPlayer(false);
    setShowAutomaticProviderSerchModal(true);
  };

  const playEpisode = async (
    provAnimeId: string,
    episode: number = animeEpisodeNumber,
  ) => {
    const request = ++playRequestRef.current;
    if (trailerRef.current) trailerRef.current.pause();
    setShowPlayer(true);
    setLoading(true);

    const video = await getSourceFromProvider(provAnimeId, episode).catch(
      () => null,
    );
    if (request !== playRequestRef.current) return;
    if (!video) {
      setLoading(false);
      setShowPlayer(false);
      if (isLatinoSource()) {
        // this episode has no Latin Spanish dub: play it subtitled
        applyAudio('SUB');
        toast(
          t('Episode {n} is not dubbed in Latin Spanish: playing it subtitled.', {
            n: episode,
          }),
          { duration: 5000 },
        );
        searchMatch(episode);
        return;
      }
      toast.error(
        t('Episode {n} was not found in this source.', { n: episode }),
        { duration: 6000 },
      );
      return;
    }
    // it plays in Latin Spanish: the card gets the "Latino" tag
    if (getActiveSource() === 'LATINO')
      setLatinoConfirmed(listAnimeData.media.id!, true);
    setPlayerISource(video);
    setProviderAnimeId(provAnimeId);
  };

  const handleLocalProgressChange = (localProgress: number) => {
    setLocalProgress(localProgress);
  };

  const handleChangeLoading = (value: boolean) => {
    setLoading(value);
  };

  const handlePlayerClose = () => {
    playRequestRef.current += 1;
    try {
      // if (trailerRef.current) trailerRef.current.play();
      setShowPlayer(false);
    } catch (error) {
      console.log(error);
    }
  };

  return ReactDOM.createPortal(
    <>
      <AutomaticProviderSearchModal
        show={showAutomaticProviderSerchModal}
        onClose={() => {
          setShowAutomaticProviderSerchModal(false);
        }}
        listAnimeData={listAnimeData}
        episode={animeEpisodeNumber}
        onPlay={playEpisode}
      />

      {showPlayer && (
        <VideoPlayer
          source={playerISource}
          listAnimeData={listAnimeData}
          providerAnimeId={providerAnimeId}
          episodesInfo={episodesInfo}
          animeEpisodeNumber={animeEpisodeNumber}
          show={showPlayer}
          loading={loading}
          onLocalProgressChange={handleLocalProgressChange}
          onChangeLoading={handleChangeLoading}
          onClose={handlePlayerClose}
        />
      )}

      <ModalPageShadow show={show} />
      <ModalPage modalRef={ref} show={show} closeModal={closeModal}>
        <div className="anime-page" onClick={handleClickOutside}>
          <div className="content-wrapper" ref={modalRef}>
            <button className="exit" onClick={() => closeModal()}>
              <FontAwesomeIcon className="i" icon={faXmark} />
            </button>

            <div className="up">
              <AnimeModalWatchButtons
                listAnimeData={listAnimeData}
                localProgress={localProgress}
                onPlay={searchMatch}
                loading={false} // loading disabled
              />

              {latinoState === 'unavailable' ? (
                // no Latin Spanish dub for this series: only subtitles exist
                <div className="audio-choice">
                  <span>{t('Spanish subtitles')}</span>
                </div>
              ) : (
                <div
                  className="audio-choice"
                  role="radiogroup"
                  aria-label={t('Audio')}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={audio === 'LATINO'}
                    onClick={() => chooseAudio('LATINO')}
                  >
                    {t('Latin Spanish dub')}
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={audio === 'SUB'}
                    onClick={() => chooseAudio('SUB')}
                  >
                    {t('Spanish subtitles')}
                  </button>
                </div>
              )}

              {canRePlayTrailer && (
                <div className="trailer-volume show-trailer">
                  <ButtonCircle
                    icon={trailerVolumeOn ? faVolumeHigh : faVolumeXmark}
                    tint="empty"
                    shadow
                    tooltipText={trailerVolumeOn ? t('Volume off') : t('Volume on')}
                    onClick={toggleTrailerVolume}
                  />
                </div>
              )}

              {trailer && (
                <div
                  className={`trailer-wrapper ${
                    canRePlayTrailer ? 'show-opacity' : ''
                  }`}
                >
                  <video
                    ref={trailerRef}
                    src={`https://inv.tux.pizza/latest_version?id=${listAnimeData.media.trailer?.id}&itag=18`}
                    className="trailer"
                    preload="none"
                    loop
                    playsInline
                    autoPlay
                    onPlay={handleTrailerPlay}
                    onLoadedMetadata={handleTrailerLoad}
                    onError={handleTrailerError}
                  />
                </div>
              )}

              <div className="banner-wrapper">
                {(alternativeBanner || listAnimeData.media.bannerImage) &&
                episodesInfoHasFetched ? (
                  <img
                    src={alternativeBanner || listAnimeData.media.bannerImage}
                    className="banner show-opacity"
                    alt="Banner"
                  />
                ) : episodesInfoHasFetched &&
                  listAnimeData.media.coverImage?.extraLarge ? (
                  // no banner: use the blurred cover instead of a blank box
                  <img
                    src={listAnimeData.media.coverImage.extraLarge}
                    className="banner banner-from-cover show-opacity"
                    alt="Banner"
                  />
                ) : null}
              </div>
            </div>

            <div className="content">
              <div className="left">
                <h1 className="title">{getTitle(listAnimeData.media)}</h1>
                <ul className="info">
                  {listAnimeData.media.isAdult && (
                    <li style={{ color: '#ff6b6b' }}>
                      <FontAwesomeIcon
                        className="i"
                        icon={faCircleExclamation}
                        style={{ marginRight: 7 }}
                      />
                      {t("Adults")}
                    </li>
                  )}
                  <li style={{ color: '#e5a639' }}>
                    <FontAwesomeIcon
                      className="i"
                      icon={faStar}
                      style={{ marginRight: 7 }}
                    />
                    {getParsedMeanScore(listAnimeData.media)}%
                  </li>
                  <AnimeModalStatus status={listAnimeData.media.status} />
                  <li>
                    <FontAwesomeIcon
                      className="i"
                      icon={faTv}
                      style={{ marginRight: 7 }}
                    />
                    {getParsedFormat(listAnimeData.media.format)}
                  </li>
                  <AnimeModalEpisodes listAnimeData={listAnimeData} />
                </ul>
                <AnimeModalDescription listAnimeData={listAnimeData} />
              </div>
              <div className="right">
                <p className="additional-info">
                  {t('Released on: ')}
                  <span>
                    {t(capitalizeFirstLetter(listAnimeData.media.season ?? '?'))}{' '}
                    {getParsedSeasonYear(listAnimeData.media)}
                  </span>
                </p>
                <AnimeModalGenres genres={listAnimeData.media.genres ?? []} />
                <AnimeModalOtherTitles
                  synonyms={listAnimeData.media.synonyms ?? []}
                />
              </div>
            </div>
            {/* a movie is one video: the watch button is enough */}
            {listAnimeData.media.format !== 'MOVIE' && (
              <EpisodesSection
                episodesInfo={episodesInfo}
                episodesInfoHasFetched={episodesInfoHasFetched}
                listAnimeData={listAnimeData}
                loading={loading}
                onPlay={searchMatch}
              />
            )}
            {((relatedAnime && relatedAnime.length > 0) ||
              (recommendedAnime && recommendedAnime.length > 0)) && (
              <AnimeSections
                id={'recommended'}
                selectedLabel={(relatedAnime && 'Related') || 'Recommended'}
                onClick={() => {
                  setOnScreen(false);
                  closeModal(false);
                }}
                options={[
                  {
                    label: t("Related"),
                    value: relatedAnime === undefined ? [] : relatedAnime,
                  },
                  {
                    label: t("Recommended"),
                    value:
                      recommendedAnime === undefined ? [] : recommendedAnime,
                  },
                ]}
              />
            )}
          </div>
        </div>
      </ModalPage>
      <Toaster />
    </>,
    modalsRoot!,
  );
};

export default AnimeModal;
