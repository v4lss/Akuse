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

type AdultRows = { trending: ListAnimeData[]; popular: ListAnimeData[] };
// fetched once per session, reused when coming back to the tab
let adultRowsCache: Promise<AdultRows> | null = null;

const fetchAdultRows = (): Promise<AdultRows> => {
  if (!adultRowsCache) {
    const row = async (sort: string) =>
      animeDataToListAnimeData(
        await searchFilteredAnime(
          `genre: "Hentai", isAdult: true, sort: ${sort}, type: ANIME`,
          null,
        ),
      ).slice(0, 20);
    adultRowsCache = Promise.all([
      row('TRENDING_DESC'),
      row('POPULARITY_DESC'),
    ]).then(([trending, popular]) => ({ trending, popular }));
    adultRowsCache.catch(() => {
      adultRowsCache = null;
    });
  }
  return adultRowsCache;
};

/** hentai rows for the home tab, only when +18 content is enabled */
const useAdultRows = (): AdultRows | undefined => {
  const enabled = STORE.get('adult_content') as boolean;
  const [rows, setRows] = useState<AdultRows>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetchAdultRows()
      .then((r) => alive && setRows(r))
      .catch((error) => console.log('Adult rows error: ' + error));
    return () => {
      alive = false;
    };
  }, [enabled]);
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
  const adultRows = useAdultRows();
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
