import { useContext, useEffect, useState } from 'react';

import { getTitle } from '../../modules/utils';
import { ListAnimeData, UserInfo } from '../../types/anilistAPITypes';
import { AuthContext } from '../App';
import AnimeSection from '../components/AnimeSection';
import Slideshow from '../components/Slideshow';
import Store from 'electron-store'
import Heading from '../components/Heading';
import { t } from '../../modules/i18n';
import { searchFilteredAnime } from '../../modules/anilist/anilistApi';
import { animeDataToListAnimeData } from '../../modules/utils';

const STORE = new Store()

type Rows = { trending: ListAnimeData[]; popular: ListAnimeData[] };
// fetched once per session, reused when coming back to the tab
const rowsCache = new Map<string, Promise<Rows>>();

/** trending and most popular anime matching an AniList filter */
const fetchRows = (filter: string): Promise<Rows> => {
  if (!rowsCache.has(filter)) {
    const row = async (sort: string) =>
      animeDataToListAnimeData(
        await searchFilteredAnime(`${filter}, sort: ${sort}, type: ANIME`, null),
      ).slice(0, 20);
    const rows = Promise.all([row('TRENDING_DESC'), row('POPULARITY_DESC')]).then(
      ([trending, popular]) => ({ trending, popular }),
    );
    rows.catch(() => rowsCache.delete(filter));
    rowsCache.set(filter, rows);
  }
  return rowsCache.get(filter)!;
};

const useRows = (filter: string, enabled = true): Rows | undefined => {
  const [rows, setRows] = useState<Rows>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetchRows(filter)
      .then((r) => alive && setRows(r))
      .catch((error) => console.log('Home rows error: ' + error));
    return () => {
      alive = false;
    };
  }, [filter, enabled]);
  return enabled ? rows : undefined;
};

interface Tab1Props {
  userInfo?: UserInfo
  currentListAnime?: ListAnimeData[];
  trendingAnime?: ListAnimeData[];
  mostPopularAnime?: ListAnimeData[];
  nextReleasesAnime?: ListAnimeData[];
  recommendedAnime?: ListAnimeData[];
}

const Tab1: React.FC<Tab1Props> = ({
  userInfo,
  currentListAnime,
  trendingAnime,
  mostPopularAnime,
  nextReleasesAnime,
  recommendedAnime,
}) => {
  // const [fetchedRecommended, setFetchedRecommended] = useState<boolean>(false);
  const hasHistory = useContext(AuthContext);
  const movieRows = useRows('format: MOVIE, isAdult: false');
  // hentai rows only when +18 content is enabled
  const adultRows = useRows(
    'genre: "Hentai", isAdult: true',
    STORE.get('adult_content') as boolean,
  );
  const recommendedFrom = hasHistory &&
                          recommendedAnime &&
                          recommendedAnime.length > 0 &&
                          recommendedAnime[recommendedAnime.length - 1] || undefined;
  let recommendedTitle = recommendedFrom &&
                           getTitle(recommendedFrom.media);

  return (
    <div className="body-container  show-tab">
      <div className="main-container lifted">
        <main>
          {STORE.get('light_mode') as boolean && <Heading text={t("Discover")} />}

          <Slideshow listAnimeData={trendingAnime} />

          <div className="section-container">
            {hasHistory && (
              <AnimeSection
                title={t("Continue Watching")}
                animeData={currentListAnime}
              />
            )}
            <AnimeSection title={t("Trending Now")} animeData={trendingAnime} />
            {hasHistory && recommendedFrom && (
              <AnimeSection
                title={t('Because you watched {title}', {
                  title:
                    recommendedTitle && recommendedTitle.length > 58
                      ? recommendedTitle.substring(0, 58) + '...'
                      : recommendedTitle,
                })}
                animeData={recommendedAnime?.slice(0, -1)}
              />
            )}
            <AnimeSection title={t("Most Popular")} animeData={mostPopularAnime} />
            {movieRows && (
              <>
                <AnimeSection
                  title={t('Trending Movies')}
                  animeData={movieRows.trending}
                />
                <AnimeSection
                  title={t('Most Popular Movies')}
                  animeData={movieRows.popular}
                />
              </>
            )}
            {adultRows && (
              <>
                <AnimeSection
                  title={t('Trending Hentai')}
                  animeData={adultRows.trending}
                />
                <AnimeSection
                  title={t('Most Popular Hentai')}
                  animeData={adultRows.popular}
                />
              </>
            )}
            {/* <AnimeSection title="Next Releases" animeData={nextReleasesAnime} /> */}
          </div>
        </main>
      </div>
    </div>
  );
};

export default Tab1;
