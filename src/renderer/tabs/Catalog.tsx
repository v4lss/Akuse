import './styles/Catalog.css';

import Store from 'electron-store';
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { FORMATS, GENRES, SEASONS, SORTS, TAGS } from '../../constants/anilist';
import { JAPANESE, searchFilteredAnime } from '../../modules/anilist/anilistApi';
import { t } from '../../modules/i18n';
import { knownLatino, latinoIds } from '../../modules/latinoCatalog';
import { searchOwnAnimes } from '../../modules/ownCatalog';
import { animeDataToListAnimeData } from '../../modules/utils';
import { PageInfo } from '../../types/anilistGraphQLTypes';
import AnimeEntry from '../components/AnimeEntry';
import Choice from '../components/Choice';
import Notice from '../components/Notice';
import Select from '../components/Select';
import usePages, { Page } from '../hooks/usePages';

const STORE = new Store();
const HENTAI = 'Hentai';
const NO_FILTERS = {
  language: '',
  tag: '',
  season: '',
  year: '',
  format: '',
  sort: '',
};

/** every anime: by genre, with filters, or the ones that match what was searched */
const Catalog = () => {
  const { state } = useLocation();
  const title: string = state?.q?.trim() ?? '';
  const adult = !!STORE.get('adult_content');

  const [genre, setGenre] = useState<string>(state?.genre ?? '');
  const [filters, setFilters] = useState(NO_FILTERS);
  const change = (filter: Partial<typeof NO_FILTERS>) =>
    setFilters((current) => ({ ...current, ...filter }));

  // a genre pressed on the page of an anime
  useEffect(() => {
    if (state?.genre) {
      setGenre(state.genre);
      setFilters(NO_FILTERS);
    }
  }, [state]);

  const year = /^\d{4}$/.test(filters.year) ? filters.year : '';
  // the ones found while browsing wait for the next time it is chosen
  const language = useMemo(
    () =>
      filters.language &&
      `${filters.language === 'LATINO' ? 'id_in' : 'id_not_in'}: [${latinoIds()}]`,
    [filters.language],
  );
  const sort = filters.sort || (title ? '' : 'POPULARITY_DESC');
  const query = [
    title && `search: ${JSON.stringify(title)}`,
    genre && `genre: "${genre}"`,
    // 0 to 100: how much of the anime is about it
    filters.tag && `tag: "${filters.tag}", minimumTagRank: 50`,
    language,
    filters.season && `season: ${filters.season}`,
    year && `seasonYear: ${year}`,
    filters.format && `format: ${filters.format}`,
    sort && `sort: ${sort}`,
    genre === HENTAI ? 'isAdult: true' : !(adult && title) && 'isAdult: false',
    // by its title, one from another country is found too
    !title && JAPANESE,
    'type: ANIME',
  ]
    .filter(Boolean)
    .join(', ');

  // while the title is being typed nothing is asked
  const [asked, setAsked] = useState(query);
  useEffect(() => {
    const wait = setTimeout(() => setAsked(query), title ? 350 : 0);
    return () => clearTimeout(wait);
  }, [query]);

  const loadPage = async (page: number): Promise<Page> => {
    const [found, own] = await Promise.all([
      searchFilteredAnime(asked, null, page),
      // the ones AniList does not have, once
      page === 1 && !filters.tag
        ? searchOwnAnimes({
            title,
            genre,
            season: filters.season,
            year,
            format: filters.format,
            adult: adult && (genre === HENTAI || !!title),
          })
        : [],
    ]);
    return {
      anime: animeDataToListAnimeData(found).concat(
        own.filter(
          ({ media }) =>
            !filters.language ||
            !!knownLatino(media) === (filters.language === 'LATINO'),
        ),
      ),
      more: !!(found.pageInfo as PageInfo | undefined)?.hasNextPage,
    };
  };
  const { anime, empty, old, failed, reload, scroller } = usePages(asked, loadPage);
  const waiting = old || asked !== query;

  return (
    <main className="body-container" {...scroller}>
      <header>
        <h1>{title ? t('Results for "{q}"', { q: title }) : t('Catalog')}</h1>
        <div className="filters">
          <Select
            ariaLabel={t('Language')}
            options={[
              { label: t('Any language'), value: '' },
              { label: 'Latino', value: 'LATINO' },
              { label: t('Subtitled only'), value: 'SUB' },
            ]}
            selectedValue={filters.language}
            onChange={(chosen) => change({ language: chosen })}
          />
          <Select
            ariaLabel={t('Tag')}
            options={[{ label: t('Any tag'), value: '' }, ...TAGS]}
            selectedValue={filters.tag}
            onChange={(tag) => change({ tag })}
          />
          <Select
            ariaLabel={t('Season')}
            options={[{ label: t('Any season'), value: '' }, ...SEASONS.slice(1)]}
            selectedValue={filters.season}
            onChange={(season) => change({ season })}
          />
          <input
            type="number"
            className="input"
            aria-label={t('Year')}
            placeholder={t('Year')}
            min={1940}
            max={2100}
            value={filters.year}
            onChange={({ target }) => change({ year: target.value })}
          />
          <Select
            ariaLabel={t('Format')}
            options={[{ label: t('Any format'), value: '' }, ...FORMATS.slice(1)]}
            selectedValue={filters.format}
            onChange={(format) => change({ format })}
          />
          <Select
            ariaLabel={t('Sort')}
            options={[
              { label: t(title ? 'Best match' : 'Most popular'), value: '' },
              ...SORTS.slice(1).filter(({ value }) => title || value !== 'POPULARITY_DESC'),
            ]}
            selectedValue={filters.sort}
            onChange={(chosen) => change({ sort: chosen })}
          />
          {Object.values(filters).some(Boolean) && (
            <button
              type="button"
              className="button quiet"
              onClick={() => setFilters(NO_FILTERS)}
            >
              {t('Clear filters')}
            </button>
          )}
        </div>
        <Choice
          label={t('Genre')}
          options={[
            { label: t('All'), value: '' },
            ...GENRES.slice(1),
            ...(adult ? [{ label: HENTAI, value: HENTAI }] : []),
          ]}
          value={genre}
          onChange={setGenre}
        />
      </header>

      {failed ? (
        <Notice
          title={t('AniList is not answering')}
          text={t('The catalog comes from there. Check your connection, or try again in a minute.')}
          onRetry={reload}
        />
      ) : empty && !waiting ? (
        <Notice
          title={t('Nothing matches')}
          text={t(
            title
              ? 'Try the title in Japanese or English, or fewer filters.'
              : 'Try with fewer filters.',
          )}
        />
      ) : (
        <div className="covers" data-waiting={waiting || undefined}>
          {anime?.length
            ? anime.map((entry) => <AnimeEntry key={entry.media.id} listAnimeData={entry} />)
            : Array.from({ length: 24 }, (_, index) => <AnimeEntry key={index} />)}
        </div>
      )}
    </main>
  );
};

export default Catalog;
