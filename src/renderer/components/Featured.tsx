import './styles/Featured.css';

import { faPlay } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Store from 'electron-store';
import { useContext, useEffect, useMemo, useState } from 'react';

import { getAnimeExtras } from '../../modules/episodesInfo';
import { getEpisodeHistory } from '../../modules/history';
import { getLanguage, t } from '../../modules/i18n';
import { getSpanishSynopsis } from '../../modules/spanishInfo';
import {
  airingDate,
  getTitle,
  isSingle,
  plainText,
} from '../../modules/utils';
import {
  inLibrary,
  nextEpisode,
  watchLabel,
  Watching,
} from '../../modules/watching';
import { ListAnimeData } from '../../types/anilistAPITypes';
import { OpenAnimeContext } from '../openAnime';
import { useScene } from '../Scene';
import { cardInfo } from './AnimeEntry';
import Row from './Row';
import WatchEntry from './WatchEntry';

const STORE = new Store();
const HOW_MANY = 6;

/** what everyone is watching and the viewer has not started */
const toStart = (trending: ListAnimeData[], nothingElse: boolean) => {
  const withArt = trending.filter(({ media }) => media.bannerImage);
  const unseen = withArt.filter(({ media }) => !inLibrary(media.id!));
  return (unseen.length || !nothingElse ? unseen : withArt)
    .slice(0, HOW_MANY)
    .map((anime) => ({ anime, next: nextEpisode(anime.media) }));
};

/** "Episodio 7", "quedan 12 min", or when it comes out */
const watchingInfo = ({ anime: { media }, next }: Watching) => [
  !isSingle(media) && t('Episode {n}', { n: next.episode }),
  !!next.time &&
    !!next.duration &&
    t('{n} min left', { n: Math.ceil((next.duration - next.time) / 60) }),
  !next.aired &&
    (media.nextAiringEpisode?.airingAt
      ? airingDate(media.nextAiringEpisode.airingAt)
      : t('Unreleased')),
];

const line = (parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' · ');

/** the first screen: one anime on the scene, and the tray to change it */
const Featured: React.FC<{
  /** both undefined while they load */
  watching?: Watching[];
  trending?: ListAnimeData[];
}> = ({ watching, trending }) => {
  const openAnime = useContext(OpenAnimeContext);
  const [chosenId, setChosenId] = useState<number>();
  const others = useMemo(
    () => toStart(trending ?? [], !watching?.length),
    [trending, watching],
  );
  const all = [...(watching ?? []), ...others];
  const chosen =
    all.find(({ anime }) => anime.media.id === chosenId) ??
    // the first one that can be played now
    all.find(({ next }) => next?.aired) ??
    all[0];
  const media = chosen?.anime.media;
  const mine = watching?.find((entry) => entry === chosen);

  const [extras, setExtras] =
    useState<Awaited<ReturnType<typeof getAnimeExtras>>>();
  const [synopsis, setSynopsis] = useState<string | null>(null);
  useEffect(() => {
    setExtras(undefined);
    setSynopsis(null);
    if (!media) return undefined;
    let alive = true;
    getAnimeExtras(media.id!).then((found) => alive && setExtras(found));
    if (!mine)
      (getLanguage() === 'es'
        ? getSpanishSynopsis(media)
        : Promise.resolve(media.description ?? null)
      ).then((text) => alive && setSynopsis(text && plainText(text)));
    return () => {
      alive = false;
    };
  }, [media?.id]);
  useScene(
    ...(extras && media
      ? [extras.fanart, media.bannerImage, media.coverImage?.extraLarge]
      : []),
  );

  const loading = !watching || (!watching.length && !trending);
  if (!loading && !chosen) return null;

  const episode = mine && extras?.episodes?.[mine.next.episode];
  const episodeTitle =
    !STORE.get('hide_unseen') && (episode?.title?.es ?? episode?.title?.en);

  const card = (
    { anime, next }: (typeof all)[number],
    picture: string | null | undefined,
    info: string,
  ) => (
    <WatchEntry
      key={anime.media.id}
      media={anime.media}
      picture={picture ?? anime.media.coverImage?.extraLarge}
      info={info}
      seen={next?.time && next.duration ? next.time / next.duration : 0}
      chosen={anime === chosen?.anime}
      onChoose={() => setChosenId(anime.media.id)}
      onPlay={
        next?.aired === false
          ? undefined
          : () => openAnime(anime, next?.episode ?? 1)
      }
    />
  );

  return (
    <section className="now" aria-label={t('Featured')}>
      {media && !loading && (
        <div className="about" key={media.id}>
          <h1>{getTitle(media)}</h1>
          <p className="info">
            {line(
              mine
                ? [...watchingInfo(mine), episodeTitle]
                : [
                    cardInfo(media),
                    ...(media.genres ?? []).slice(0, 3).map((name) => t(name)),
                  ],
            )}
          </p>
          {synopsis && <p className="synopsis">{synopsis}</p>}
          <div className="actions">
            {chosen.next?.aired !== false && (
              <button
                type="button"
                className="button primary"
                onClick={() =>
                  openAnime(chosen.anime, chosen.next?.episode ?? 1)
                }
              >
                <FontAwesomeIcon icon={faPlay} aria-hidden="true" />
                {watchLabel(media, chosen.next)}
              </button>
            )}
            <button
              type="button"
              className="button"
              onClick={() => openAnime(chosen.anime)}
            >
              {t('See its page')}
            </button>
          </div>
        </div>
      )}

      <div className="tray glass">
        <Row>
          {loading ? (
            <div className="group" aria-hidden="true">
              <h2>{t('Continue Watching')}</h2>
              <div>
                {Array.from({ length: 8 }, (_, index) => (
                  <WatchEntry key={index} />
                ))}
              </div>
            </div>
          ) : (
            <>
              {!!watching.length && (
                <div className="group">
                  <h2>{t('Continue Watching')}</h2>
                  <div>
                    {watching.map((entry) =>
                      card(
                        entry,
                        getEpisodeHistory(
                          entry.anime.media.id!,
                          entry.next.episode,
                        )?.data?.image ?? entry.anime.media.bannerImage,
                        line(watchingInfo(entry)),
                      ),
                    )}
                  </div>
                </div>
              )}
              {!!others.length && (
                <div className="group">
                  <h2>{t('To start')}</h2>
                  <div>
                    {others.map((entry) =>
                      card(
                        entry,
                        entry.anime.media.bannerImage,
                        cardInfo(entry.anime.media),
                      ),
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </Row>
      </div>
    </section>
  );
};

export default Featured;
