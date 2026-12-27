import './styles/Profile.css';

import { faPlus, faUser, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import {
  isAkuseAccount,
  listEntry,
  onListChange,
} from '../../modules/akuseAccount';
import { getAnimesByIds } from '../../modules/anilist/anilistApi';
import { getAnimeExtras } from '../../modules/episodesInfo';
import { onHistoryChange } from '../../modules/history';
import { getLocale, t } from '../../modules/i18n';
import { getTitle } from '../../modules/utils';
import { viewerStats } from '../../modules/viewerStats';
import { loadLibrary, watchedEpisodes } from '../../modules/watching';
import { ListAnimeData } from '../../types/anilistAPITypes';
import { Media } from '../../types/anilistGraphQLTypes';
import AnimeEntry from '../components/AnimeEntry';
import AnimeSection, { Section } from '../components/AnimeSection';
import AccountModal from '../components/modals/AccountModal';
import FavouriteModal from '../components/modals/FavouriteModal';
import ProfileModal from '../components/modals/ProfileModal';
import Notice from '../components/Notice';
import PageHead from '../components/PageHead';
import Row from '../components/Row';
import useLoad from '../hooks/useLoad';
import { useScene } from '../Scene';
import { MAX_FAVOURITES, ViewerContext } from '../viewer';

const asEntry = (media: Media): ListAnimeData => ({
  id: null,
  mediaId: null,
  media,
});

const hours = (minutes: number) =>
  minutes < 60
    ? t('{n} min', { n: minutes })
    : t(minutes < 120 ? '1 hour' : '{n} hours', {
        n: Math.floor(minutes / 60),
      });

/** the genres of what was watched, the most watched as the full bar */
const Genres: React.FC<{ genres: { genre: string; minutes: number }[] }> = ({
  genres,
}) => (
  <ul className="genres">
    {genres.map(({ genre, minutes }) => (
      <li
        key={genre}
        style={{ '--part': minutes / genres[0].minutes } as React.CSSProperties}
      >
        <span>{t(genre)}</span>
        <span className="time">{hours(minutes)}</span>
      </li>
    ))}
  </ul>
);

const Profile = () => {
  const account = isAkuseAccount();
  const { viewer, failed, reload, toggleFavourite } = useContext(ViewerContext);
  const library = useLoad('library', loadLibrary);
  const [open, setOpen] = useState<
    'account' | 'login' | 'signup' | 'favourite'
  >();

  useEffect(() => {
    const stop = [onListChange, onHistoryChange].map((on) =>
      on(library.reload),
    );
    return () => stop.forEach((off) => off());
  }, []);

  const ids = viewer?.favourites ?? [];
  // they may not be in the library: the ones of the library are shown meanwhile
  const { data: loaded } = useLoad(`favourites ${ids}`, () =>
    getAnimesByIds(ids),
  );
  // when one goes the rest are asked for again: they stay on screen meanwhile
  const shown = useRef(loaded);
  shown.current = loaded ?? shown.current;
  const favourites = ids.map(
    (id) =>
      shown.current?.get(id) ??
      library.data?.find(({ media }) => media.id === id)?.media ??
      null,
  );
  const [art, setArt] = useState<string | null>();
  useScene(art);
  const first = favourites[0];
  useEffect(() => {
    if (!first) {
      setArt(undefined);
      return undefined;
    }
    let alive = true;
    getAnimeExtras(first.id!).then(
      ({ fanart }) => alive && setArt(fanart ?? first.bannerImage),
    );
    return () => {
      alive = false;
    };
  }, [first?.id]);

  /** the covers of the favourites take them out instead of opening them */
  const [removing, setRemoving] = useState(false);
  const [leaving, setLeaving] = useState<number>();
  const remove = async (id: number) => {
    if (leaving) return;
    setLeaving(id);
    const error = await toggleFavourite(id);
    setLeaving(undefined);
    if (error) toast.error(t(error));
    else if (ids.length === 1) setRemoving(false);
  };

  const stats = useMemo(
    () => library.data && viewerStats(library.data, watchedEpisodes),
    [library.data],
  );
  const scoreOf = ({ media }: ListAnimeData) =>
    listEntry(media.id!)?.score ?? 0;
  const completed = library.data?.filter(
    ({ media }) => listEntry(media.id!)?.status === 'COMPLETED',
  );
  const best = library.data
    ?.filter(scoreOf)
    .sort((a, b) => scoreOf(b) - scoreOf(a))
    .slice(0, 12);

  return (
    <main className="body-container profile">
      <PageHead
        picture={
          viewer?.avatar ? (
            <img
              className="avatar"
              src={viewer.avatar}
              alt=""
              width={148}
              height={148}
            />
          ) : (
            <span className="avatar">
              <FontAwesomeIcon icon={faUser} aria-hidden="true" />
            </span>
          )
        }
      >
        <h1 className="selectable">{viewer?.name || t('Your profile')}</h1>
        {stats && stats.episodes > 0 ? (
          <p className="tally">
            {t(stats.anime === 1 ? '1 anime' : '{n} anime', { n: stats.anime })}
            ,{' '}
            {t(stats.episodes === 1 ? '1 episode' : '{n} episodes', {
              n: stats.episodes,
            })}
            , {hours(stats.minutes)}
          </p>
        ) : (
          stats && (
            <p className="info">{t('What you watch is counted here.')}</p>
          )
        )}
        {account ? (
          <>
            {failed && (
              <p className="info">
                {t('Your account could not be loaded.')}{' '}
                <button type="button" className="link" onClick={reload}>
                  {t('Try again')}
                </button>
              </p>
            )}
            {viewer?.since && (
              <p className="info">
                {t('On akuse since {date}', {
                  date: new Date(viewer.since).toLocaleDateString(getLocale(), {
                    month: 'long',
                    year: 'numeric',
                  }),
                })}
              </p>
            )}
            <button
              type="button"
              className="button"
              disabled={!viewer}
              onClick={() => setOpen('account')}
            >
              {t('Edit account')}
            </button>
          </>
        ) : (
          <>
            <p className="info">
              {t(
                'Without an account, all of this stays only on this device.',
              )}
            </p>
            <div className="actions">
              <button
                type="button"
                className="button primary"
                onClick={() => setOpen('signup')}
              >
                {t('Create account')}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => setOpen('login')}
              >
                {t('Log-In')}
              </button>
            </div>
          </>
        )}
      </PageHead>

      <div className="covers sides">
        <Section
          title={t('Favourites')}
          aside={
            ids.length > 0 && (
              <button
                type="button"
                className={removing ? 'button' : 'button quiet'}
                onClick={() => setRemoving(!removing)}
              >
                {t(removing ? 'Done' : 'Remove')}
              </button>
            )
          }
        >
          <div className="favourites">
            {Array.from({ length: MAX_FAVOURITES }, (_, index) => {
              const media = favourites[index];
              // by its place: when one goes, the focus stays on the next
              if (media && removing)
                return (
                  <button
                    key={index}
                    type="button"
                    className="card"
                    aria-label={`${t('Remove from favourites')}: ${getTitle(media)}`}
                    aria-busy={leaving === media.id}
                    // the second click of a double one falls on the next favourite
                    onClick={({ detail }) => detail < 2 && remove(media.id!)}
                  >
                    <span className="picture blank">
                      <img
                        src={media.coverImage?.large}
                        alt=""
                        width={230}
                        height={322}
                      />
                      <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
                    </span>
                    <span className="title">{getTitle(media)}</span>
                  </button>
                );
              // an id alone can be the number of a place: Cowboy Bebop is 1
              if (media)
                return (
                  <AnimeEntry
                    key={`anime ${media.id}`}
                    listAnimeData={asEntry(media)}
                  />
                );
              // chosen, but its data is on its way
              if (index < ids.length || !viewer)
                return <AnimeEntry key={index} />;
              return (
                <button
                  key={index}
                  type="button"
                  className="card"
                  onClick={() => setOpen('favourite')}
                >
                  <span className="picture blank">
                    <FontAwesomeIcon icon={faPlus} aria-hidden="true" />
                  </span>
                  <span className="title">{t('Choose')}</span>
                </button>
              );
            })}
          </div>
        </Section>
        {!!stats?.genres.length && (
          <Section title={t('What you watch most')}>
            <Genres genres={stats.genres.slice(0, 6)} />
          </Section>
        )}
      </div>

      {library.failed && (
        <Notice
          title={t('Your list could not be loaded')}
          text={t(
            'Your account or AniList is not answering. Check your connection, or try again in a minute.',
          )}
          onRetry={library.reload}
        />
      )}
      {!!best?.length && (
        <Section title={t('Your best scores')}>
          <Row>
            {best.map((entry) => (
              <AnimeEntry
                key={entry.media.id}
                listAnimeData={entry}
                info={t('Your score: {n}', { n: scoreOf(entry) })}
              />
            ))}
          </Row>
        </Section>
      )}
      {!!completed?.length && (
        <AnimeSection
          title={t('Finished: {n}', { n: completed.length })}
          animeData={completed}
        />
      )}

      {open === 'account' && (
        <ProfileModal onClose={() => setOpen(undefined)} />
      )}
      {(open === 'login' || open === 'signup') && (
        <AccountModal mode={open} onClose={() => setOpen(undefined)} />
      )}
      {open === 'favourite' && (
        <FavouriteModal
          library={library.data}
          failed={!!library.failed}
          favourites={ids}
          onClose={() => setOpen(undefined)}
          onChoose={async (id) => {
            setOpen(undefined);
            const error = await toggleFavourite(id);
            if (error) toast.error(t(error));
          }}
        />
      )}
    </main>
  );
};

export default Profile;
