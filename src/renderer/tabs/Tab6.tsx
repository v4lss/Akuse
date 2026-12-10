import './styles/Tab6.css';

import Store from 'electron-store';
import { useContext, useEffect, useRef, useState } from 'react';
import { Dots } from 'react-activity';

import { GENRES } from '../../constants/anilist';
import { searchFilteredAnime } from '../../modules/anilist/anilistApi';
import { t } from '../../modules/i18n';
import { animeDataToListAnimeData } from '../../modules/utils';
import { ListAnimeData } from '../../types/anilistAPITypes';
import { PageInfo } from '../../types/anilistGraphQLTypes';
import { ViewerIdContext } from '../App';
import AnimeEntry from '../components/AnimeEntry';
import Heading from '../components/Heading';

const STORE = new Store();
const HENTAI = 'Hentai';

/** Categories: one genre at a time, most popular first, more on scroll */
const Tab6: React.FC = () => {
  const viewerId = useContext(ViewerIdContext);
  const genres = [
    ...GENRES.filter((genre) => genre.value !== ''),
    ...(STORE.get('adult_content') ? [{ value: HENTAI, label: t(HENTAI) }] : []),
  ];

  const [genre, setGenre] = useState(genres[0].value);
  const [anime, setAnime] = useState<ListAnimeData[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const pageRef = useRef({ next: 1, hasNext: true, busy: false });
  // results of a genre the user already left are ignored
  const genreRef = useRef(genre);

  const loadPage = async (reset: boolean) => {
    const page = pageRef.current;
    if (page.busy || (!reset && !page.hasNext)) return;
    if (reset) Object.assign(page, { next: 1, hasNext: true });
    page.busy = true;
    const requested = genre;
    try {
      const adult = requested === HENTAI ? 'isAdult: true' : 'isAdult: false';
      const result = await searchFilteredAnime(
        `genre: "${requested}", ${adult}, sort: POPULARITY_DESC, type: ANIME`,
        viewerId,
        page.next,
      );
      if (genreRef.current !== requested) return;
      const pageInfo = result.pageInfo as PageInfo;
      page.hasNext = !!pageInfo?.hasNextPage;
      page.next += 1;
      const entries = animeDataToListAnimeData(result);
      setAnime((current) => (reset ? entries : current.concat(entries)));
      setStatus('ready');
    } catch (error) {
      console.log('Categories error: ' + error);
      if (genreRef.current === requested && reset) setStatus('error');
    } finally {
      page.busy = false;
    }
  };

  useEffect(() => {
    genreRef.current = genre;
    pageRef.current.busy = false;
    setStatus('loading');
    setAnime([]);
    loadPage(true);
  }, [genre, attempt]);

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    if (target.scrollHeight - target.scrollTop - target.clientHeight < 400)
      loadPage(false);
  };

  return (
    <div className="body-container show-tab" onScroll={handleScroll}>
      <div className="main-container lifted categories-page">
        <main>
          <Heading text={t('Categories')} />

          <div className="genre-list" role="group" aria-label={t('Categories')}>
            {genres.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={genre === option.value}
                onClick={() => setGenre(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {status === 'loading' && (
            <div className="categories-status">
              <Dots />
            </div>
          )}
          {status === 'error' && (
            <div className="categories-status">
              <p>{t('This category could not be loaded.')}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)}>
                {t('Try again')}
              </button>
            </div>
          )}
          {status === 'ready' && anime.length === 0 && (
            <p className="categories-status">{t('No results found.')}</p>
          )}

          <div className="entries-container">
            {anime.map((entry, index) => (
              <AnimeEntry key={entry.media.id ?? index} listAnimeData={entry} />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
};

export default Tab6;
