import { useEffect, useState } from 'react';
import Store from 'electron-store';

import { onListChange } from '../../modules/akuseAccount';
import {
  getAnimeInfo,
  getMostPopularAnime,
  getTrendingAnime,
  JAPANESE,
  searchFilteredAnime,
} from '../../modules/anilist/anilistApi';
import { onHistoryChange } from '../../modules/history';
import { t } from '../../modules/i18n';
import {
  animeDataToListAnimeData,
  getTitle,
  recommendedOf,
} from '../../modules/utils';
import { loadWatching } from '../../modules/watching';
import AnimeSection from '../components/AnimeSection';
import Choice from '../components/Choice';
import Featured from '../components/Featured';
import Notice from '../components/Notice';
import useLoad from '../hooks/useLoad';

const STORE = new Store();

const loadTrending = async () =>
  animeDataToListAnimeData(await getTrendingAnime(null));
const loadPopular = async () =>
  animeDataToListAnimeData(await getMostPopularAnime(null));

/** what people who watched one of these also watched */
const findRecommended = async () => {
  const watching = await loadWatching();
  const last = watching.slice(0, 10);
  const from = last[Math.floor(Math.random() * last.length)]?.anime.media;
  if (!from) return null;
  return { from, anime: recommendedOf(await getAnimeInfo(from.id)) };
};

// the same one until the app is closed: it would change on every visit
let recommended: ReturnType<typeof findRecommended> | undefined;
const loadRecommended = () => {
  recommended ??= findRecommended().catch((error) => {
    recommended = undefined;
    throw error;
  });
  return recommended;
};

/** a row that can show what is trending or the most popular of a kind of anime */
const KindSection: React.FC<{ title: string; filter: string }> = ({
  title,
  filter,
}) => {
  const [sort, setSort] = useState('TRENDING_DESC');
  const { data, failed, reload } = useLoad(`${filter} ${sort}`, async () =>
    animeDataToListAnimeData(
      await searchFilteredAnime(
        `${filter}, sort: ${sort}, type: ANIME, ${JAPANESE}`,
        null,
      ),
    ).slice(0, 20),
  );
  return (
    <AnimeSection
      title={title}
      animeData={data}
      onRetry={failed ? reload : undefined}
      aside={
        <Choice
          label={title}
          value={sort}
          onChange={setSort}
          options={[
            { label: t('Trending'), value: 'TRENDING_DESC' },
            { label: t('Most popular'), value: 'POPULARITY_DESC' },
          ]}
        />
      }
    />
  );
};

const Home = () => {
  const trending = useLoad('trending', loadTrending);
  const popular = useLoad('popular', loadPopular);
  const watching = useLoad('watching', loadWatching);
  const { data: recommendation } = useLoad('recommended', loadRecommended);

  useEffect(() => {
    const stop = [onListChange, onHistoryChange].map((on) =>
      on(watching.reload),
    );
    return () => stop.forEach((off) => off());
  }, []);

  if (trending.failed && popular.failed)
    return (
      <main className="body-container">
        <Notice
          title={t('AniList is not answering')}
          text={t(
            'The lists of anime come from there. Check your connection, or try again in a minute.',
          )}
          onRetry={() =>
            [trending, popular, watching].forEach(({ reload }) => reload())
          }
        />
      </main>
    );

  return (
    <main className="body-container home">
      <Featured
        watching={watching.failed ? [] : watching.data}
        trending={trending.failed ? [] : trending.data}
      />

      <AnimeSection
        title={t('Trending Now')}
        animeData={trending.data}
        onRetry={trending.failed ? trending.reload : undefined}
      />
      {recommendation && (
        <AnimeSection
          title={t('Because you watched {title}', {
            title: getTitle(recommendation.from),
          })}
          animeData={recommendation.anime}
        />
      )}
      <AnimeSection
        title={t('Most Popular')}
        animeData={popular.data}
        onRetry={popular.failed ? popular.reload : undefined}
      />
      <KindSection title={t('Movies')} filter="format: MOVIE, isAdult: false" />
      {!!STORE.get('adult_content') && (
        <KindSection title="Hentai" filter={'genre: "Hentai", isAdult: true'} />
      )}
    </main>
  );
};

export default Home;
