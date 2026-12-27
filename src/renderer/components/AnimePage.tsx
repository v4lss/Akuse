import './styles/AnimePage.css';

import { ISource } from '@consumet/extensions';
import { faHeart as faHeartEmpty } from '@fortawesome/free-regular-svg-icons';
import { faHeart, faPlay } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Store from 'electron-store';
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';

import { isAkuseAccount } from '../../modules/akuseAccount';
import { getAnimeInfo } from '../../modules/anilist/anilistApi';
import { Episodes, getAnimeExtras } from '../../modules/episodesInfo';
import { getAnimeHistory, setAnimeHistory } from '../../modules/history';
import { getLanguage, t } from '../../modules/i18n';
import { checkAvailability, findMatch } from '../../modules/latinoAvailability';
import { knownLatino, setLatinoConfirmed } from '../../modules/latinoCatalog';
import { getSourceFromProvider } from '../../modules/providers/api';
import {
  Audio,
  getSavedAudio,
  saveAudio,
  setSourceOverride,
  sourceFor,
} from '../../modules/sourceOverride';
import {
  getSpanishSynopsis,
  translateEpisodeSummaries,
} from '../../modules/spanishInfo';
import {
  airingDate,
  capitalizeFirstLetter,
  getAvailableEpisodes,
  getParsedFormat,
  getParsedStatus,
  getSequel,
  getTitle,
  getVideoId,
  isSingle,
  plainText,
  recommendedOf,
} from '../../modules/utils';
import { nextEpisode, watchLabel } from '../../modules/watching';
import { ListAnimeData } from '../../types/anilistAPITypes';
import { Media, MediaTypes } from '../../types/anilistGraphQLTypes';
import useMarks from '../hooks/useMarks';
import { OpenAnimeContext } from '../openAnime';
import { useScene } from '../Scene';
import { MAX_FAVOURITES, ViewerContext } from '../viewer';
import AnimeEntry, { cardInfo } from './AnimeEntry';
import AnimeSection, { Section } from './AnimeSection';
import Choice from './Choice';
import EpisodesSection from './EpisodesSection';
import ListStatus from './ListStatus';
import PageHead from './PageHead';
import AutomaticProviderSearchModal from './modals/AutomaticProviderSearchModal';
import SongPlayer from './player/SongPlayer';
import { useBrowserSong } from './player/usePresence';
import VideoPlayer from './player/VideoPlayer';
import Row from './Row';

const STORE = new Store();

const Synopsis: React.FC<{ media: Media }> = ({ media }) => {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [text, setText] = useState<string>();
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  // AniList only has it in English
  useEffect(() => {
    let alive = true;
    const english = plainText(media.description ?? '');
    (getLanguage() === 'es'
      ? getSpanishSynopsis(media, true)
      : Promise.resolve(null)
    )
      .catch(() => null)
      .then(
        (spanish) => alive && setText(spanish ? plainText(spanish) : english),
      );
    return () => {
      alive = false;
    };
  }, [media.id]);

  useLayoutEffect(() => {
    const element = textRef.current;
    if (element && !open)
      setCut(element.scrollHeight > element.clientHeight + 1);
  }, [text]);

  if (text === undefined)
    return <div className="synopsis loading-block" aria-hidden="true" />;

  return (
    <div>
      <p className={`synopsis selectable ${open ? 'open' : ''}`} ref={textRef}>
        {text || t('No description available.')}
      </p>
      {cut && (
        <button type="button" className="link" onClick={() => setOpen(!open)}>
          {t(open ? 'Show less' : 'Read all')}
        </button>
      )}
    </div>
  );
};

/** the anime's own relations, each with its name: "Secuela", "Película" */
const relatedOf = (media: Media) =>
  (media.relations?.edges ?? [])
    .filter(({ node }) => node.type === MediaTypes.Anime)
    .map(({ node, relationType }) => ({
      anime: { id: null, mediaId: null, media: node } as ListAnimeData,
      relation: getParsedFormat(relationType),
    }));

interface Playing {
  episode: number;
  /** null while it is being looked for */
  source: ISource | null;
}

const AnimePage: React.FC<{
  listAnimeData: ListAnimeData;
  /** episode that starts as soon as the page opens */
  play?: number;
  /** it is the one on top, not one opened before it */
  active: boolean;
}> = ({ listAnimeData, play, active }) => {
  const id = listAnimeData.media.id!;
  const pageRef = useRef<HTMLElement>(null);
  const [media, setMedia] = useState(listAnimeData.media);
  const anime = useMemo(() => ({ ...listAnimeData, media }), [media]);
  const { watched } = useMarks(media);
  const { viewer, toggleFavourite } = useContext(ViewerContext);
  const openAnime = useContext(OpenAnimeContext);

  // cards come without related anime, and saved ones may be old
  useEffect(() => {
    const airingAt = media.nextAiringEpisode?.airingAt;
    const old = airingAt && airingAt * 1000 < Date.now();
    if (media.relations && media.recommendations && !old) return undefined;
    let alive = true;
    getAnimeInfo(id)
      .then((full) => {
        if (!alive) return;
        setMedia(full);
        const saved = getAnimeHistory(id);
        if (saved)
          setAnimeHistory({ ...saved, data: { ...saved.data, media: full } });
      })
      .catch((error) => console.log(`anime ${id}: ${error?.message ?? error}`));
    return () => {
      alive = false;
    };
  }, [id]);

  const [episodes, setEpisodes] = useState<Episodes>();
  const [fanart, setFanart] = useState<string>();
  // a song's video is on YouTube: there is no dub to look for, nor sources
  const song = media.format === 'MUSIC';
  const video = song ? getVideoId(media) : undefined;
  const showBrowserSong = useBrowserSong(media, active);
  useScene(
    ...(fanart === undefined
      ? []
      : [
          fanart,
          video && `https://i.ytimg.com/vi/${video}/maxresdefault.jpg`,
          media.coverImage?.extraLarge,
        ]),
  );
  useEffect(() => {
    let alive = true;
    const show = (translated: any) => alive && setEpisodes(translated);
    getAnimeExtras(id).then((extras) => {
      if (!alive) return;
      setFanart(extras.fanart ?? media.bannerImage ?? '');
      if (!extras.episodes) return;
      show(extras.episodes);
      // in English first: the Spanish summaries replace them when they are ready
      if (getLanguage() === 'es')
        translateEpisodeSummaries(id, extras.episodes, show).then(
          show,
          () => {},
        );
    });
    return () => {
      alive = false;
    };
  }, [id]);

  // audio of this series: Latin Spanish when it exists, unless the viewer
  // chose subtitles for it. null: it is not known yet whether it exists
  const adult = !!media.isAdult;
  const unreleased = media.status === 'NOT_YET_RELEASED';
  const preferred: Audio =
    getSavedAudio(id) ??
    (STORE.get('source_flag') === 'ANIMEAV1_SUB' ? 'SUB' : 'LATINO');
  const [latino, setLatino] = useState<boolean | null>(() => {
    if (unreleased || song) return false;
    return adult ? null : knownLatino(media);
  });
  const [audio, setAudio] = useState<Audio>(
    latino === false ? 'SUB' : preferred,
  );
  const startedRef = useRef(false);

  useEffect(() => {
    if (unreleased || song) return undefined;
    let alive = true;
    checkAvailability(anime, sourceFor('LATINO', adult)).then((available) => {
      // remembered for the "Latino" tag on the cards
      if (available) setLatinoConfirmed(id, true);
      if (!alive) return;
      setLatino(available);
      // never switch the source under an episode already started
      if (!startedRef.current) setAudio(available ? preferred : 'SUB');
    });
    return () => {
      alive = false;
    };
  }, [id]);

  // the player looks for the next episodes in the source of this anime
  useEffect(() => {
    if (!active) return undefined;
    setSourceOverride(sourceFor(audio, adult));
    return () => setSourceOverride(null);
  }, [active, audio]);

  const [playing, setPlaying] = useState<Playing | null>(null);
  /** episode of an anime that no source found: the viewer looks for it */
  const [searching, setSearching] = useState<{
    episode: number;
    down: boolean;
  } | null>(null);
  // closing the player or choosing another episode while one loads must not
  // open the old one later
  const requestRef = useRef(0);

  const open = async (
    providerAnimeId: string,
    episode: number,
    choice: Audio,
  ) => {
    requestRef.current += 1;
    const request = requestRef.current;
    setPlaying({ episode, source: null });

    const source = await getSourceFromProvider(
      providerAnimeId,
      episode,
      sourceFor(choice, adult),
    ).catch(() => null);
    if (request !== requestRef.current) return;

    if (source) {
      if (choice === 'LATINO') setLatinoConfirmed(id, true);
      setPlaying({ episode, source });
    } else if (choice === 'LATINO') {
      toast(
        t('Episode {n} is not dubbed in Latin Spanish: playing it subtitled.', {
          n: episode,
        }),
      );
      setAudio('SUB');
      watch(episode, 'SUB');
    } else {
      setPlaying(null);
      toast.error(
        t('Episode {n} was not found in this source.', { n: episode }),
      );
    }
  };

  const watch = async (episode: number, choice: Audio = audio) => {
    if (song && !video) {
      window.open(
        `https://www.youtube.com/results?${new URLSearchParams({
          search_query: media.title?.romaji ?? getTitle(media),
        })}`,
      );
      showBrowserSong();
      return;
    }
    requestRef.current += 1;
    const request = requestRef.current;
    startedRef.current = true;
    setPlaying({ episode, source: null });
    if (song) return;

    let down = false;
    const match = await findMatch(anime, sourceFor(choice, adult)).catch(() => {
      down = true;
      return null;
    });
    if (request !== requestRef.current) return;

    if (match) open(match.id, episode, choice);
    else if (choice === 'LATINO') {
      setAudio('SUB');
      watch(episode, 'SUB');
    } else {
      setPlaying(null);
      setSearching({ episode, down });
    }
  };

  useEffect(() => {
    if (play) watch(play);
    else pageRef.current?.focus({ preventScroll: true });
  }, []);

  const closePlayer = () => {
    requestRef.current += 1;
    setPlaying(null);
  };

  /** plays what comes after an episode: the next one, or the first of the sequel */
  const playAfter = (episode: number) => {
    if (media.format === 'MOVIE') return undefined;
    const available = getAvailableEpisodes(media);
    if (available == null || episode < available)
      return () => watch(episode + 1);

    const sequel = getSequel(media);
    if (
      !sequel ||
      sequel.status === 'NOT_YET_RELEASED' ||
      !getAvailableEpisodes(sequel)
    )
      return undefined;
    return () => {
      closePlayer();
      openAnime({ id: null, mediaId: null, media: sequel } as ListAnimeData, 1);
    };
  };

  const history = getAnimeHistory(id)?.history;
  const next = nextEpisode(media, history, watched);
  const airingAt = media.nextAiringEpisode?.airingAt;
  const favourite = !!viewer?.favourites.includes(id);
  const score = media.meanScore;

  return (
    <main
      className="anime-page body-container tinted"
      style={{ '--tint': media.coverImage?.color } as React.CSSProperties}
      ref={pageRef}
      tabIndex={-1}
      inert={active ? undefined : ''}
    >
      <PageHead
        picture={
          <span className="picture">
            <img
              src={media.coverImage?.extraLarge ?? media.coverImage?.large}
              alt=""
              width={230}
              height={322}
            />
          </span>
        }
      >
        <h1 className="selectable">{getTitle(media)}</h1>
        <p className="info">
          {[
            media.format && getParsedFormat(media.format),
            media.seasonYear ?? media.startDate?.year,
            isSingle(media)
              ? media.duration && `${media.duration} min`
              : media.episodes &&
                t(media.episodes === 1 ? '1 episode' : '{n} episodes', {
                  n: media.episodes,
                }),
            media.status !== 'FINISHED' && getParsedStatus(media.status),
            score && t('{n}% on AniList', { n: score }),
            adult && '+18',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>

        <div className="actions">
          {!unreleased && (!next || next.aired) && (
            <button
              type="button"
              className="button primary"
              onClick={() => watch(next?.episode ?? 1)}
            >
              <FontAwesomeIcon icon={faPlay} aria-hidden="true" />
              {watchLabel(media, next)}
            </button>
          )}
          {(unreleased || (next && !next.aired)) && (
            <p className="wait">
              {airingAt
                ? t('Episode {n} airs {date}', {
                    n: media.nextAiringEpisode!.episode,
                    date: airingDate(airingAt),
                  })
                : t('Not released yet')}
            </p>
          )}
          {isAkuseAccount() && <ListStatus media={media} />}
          <button
            type="button"
            className="icon-button"
            aria-pressed={favourite}
            aria-label={t(
              favourite ? 'Remove from favourites' : 'Add to favourites',
            )}
            title={t(
              favourite ? 'Remove from favourites' : 'Add to favourites',
            )}
            onClick={async () => {
              const error = await toggleFavourite(id);
              if (error) toast.error(t(error, { n: MAX_FAVOURITES }));
            }}
          >
            <FontAwesomeIcon
              icon={favourite ? faHeart : faHeartEmpty}
              aria-hidden="true"
            />
          </button>
        </div>

        {!unreleased &&
          !song &&
          (latino === false ? (
            <p className="info">{t('Spanish subtitles')}</p>
          ) : (
            <Choice
              label={t('Audio')}
              value={audio}
              onChange={(choice) => {
                setAudio(choice);
                saveAudio(id, choice);
              }}
              options={[
                { label: t('Latin Spanish dub'), value: 'LATINO' },
                { label: t('Spanish subtitles'), value: 'SUB' },
              ]}
            />
          ))}
      </PageHead>

      <div className="details">
        <Synopsis media={media} />
        <dl>
          {media.season && (
            <div>
              <dt>{t('Released on')}</dt>
              <dd>
                {t(capitalizeFirstLetter(media.season))} {media.seasonYear}
              </dd>
            </div>
          )}
          {!!media.genres?.length && (
            <div>
              <dt>{t('Genres')}</dt>
              <dd>
                {media.genres.map((genre, index) => (
                  <span key={genre}>
                    {index > 0 && ', '}
                    <Link className="link" to="/catalog" state={{ genre }}>
                      {t(genre)}
                    </Link>
                  </span>
                ))}
              </dd>
            </div>
          )}
          {!!media.synonyms?.length && (
            <div>
              <dt>{t('Other titles')}</dt>
              <dd className="selectable">
                {media.synonyms.slice(0, 4).join(', ')}
              </dd>
            </div>
          )}
        </dl>
      </div>

      {/* for a single video the main button is enough */}
      {!isSingle(media) && !!(getAvailableEpisodes(media) || airingAt) && (
        <EpisodesSection
          media={media}
          episodes={episodes}
          art={fanart || media.bannerImage || media.coverImage?.extraLarge}
          watched={watched}
          current={next?.episode ?? 1}
          onPlay={watch}
        />
      )}

      {relatedOf(media).length > 0 && (
        <Section title={t('Related')}>
          <Row>
            {relatedOf(media).map(({ anime: related, relation }) => (
              <AnimeEntry
                key={related.media.id}
                listAnimeData={related}
                info={`${relation} · ${cardInfo(related.media)}`}
              />
            ))}
          </Row>
        </Section>
      )}
      <AnimeSection
        title={t('If you liked it')}
        animeData={recommendedOf(media)}
      />

      {searching && (
        <AutomaticProviderSearchModal
          listAnimeData={anime}
          down={searching.down}
          onClose={() => setSearching(null)}
          onPlay={(providerAnimeId) => {
            setSearching(null);
            open(providerAnimeId, searching.episode, audio);
          }}
        />
      )}
      {playing && song && <SongPlayer anime={anime} onClose={closePlayer} />}
      {playing && !song && (
        <VideoPlayer
          anime={anime}
          episode={playing.episode}
          source={playing.source}
          episodes={episodes}
          art={fanart || media.coverImage?.extraLarge}
          onEpisode={watch}
          onNext={playAfter(playing.episode)}
          onClose={closePlayer}
        />
      )}
    </main>
  );
};

export default AnimePage;
