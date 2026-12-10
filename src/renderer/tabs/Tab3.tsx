import 'react-activity/dist/Dots.css';

import {
  faDisplay,
  faFilter,
  faHeading,
  faLeaf,
  faMasksTheater,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import React, { useContext, useEffect, useRef, useState } from 'react';
import Dots from 'react-activity/dist/Dots';

import { FORMATS, GENRES, SEASONS, SORTS } from '../../constants/anilist';
import { searchFilteredAnime } from '../../modules/anilist/anilistApi';
import { animeDataToListAnimeData } from '../../modules/utils';
import { ListAnimeData } from '../../types/anilistAPITypes';
import { ViewerIdContext } from '../App';
import AnimeEntry from '../components/AnimeEntry';
import Heading from '../components/Heading';
import { faTrashCan } from '@fortawesome/free-regular-svg-icons';
import { PageInfo } from '../../types/anilistGraphQLTypes';
import Store from 'electron-store';
import { t } from '../../modules/i18n';

const store = new Store();

const Tab3: React.FC = () => {
  const viewerId = useContext(ViewerIdContext);

  const [selectedTitle, setSelectedTitle] = useState('');
  const [selectedGenre, setSelectedGenre] = useState('');
  const [selectedSeason, setSelectedSeason] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedFormat, setSelectedFormat] = useState('');
  const [selectedSort, setSelectedSort] = useState('');
  const [lastUpdate, setLastUpdate] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [page, setPage] = useState(1);

  const [searching, setSearching] = useState(false);
  const [searchedAnime, setSearchedAnime] = useState<
    ListAnimeData[] | undefined
  >([]);

  const handleTitleChange = (event: any) => {
    setSelectedTitle(event.target.value);
  };

  const handleGenreChange = (event: any) => {
    setSelectedGenre(event.target.value);
  };

  const handleSeasonChange = (event: any) => {
    setSelectedSeason(event.target.value);
  };

  const handleYearChange = (event: any) => {
    setSelectedYear(event.target.value);
  };

  const handleFormatChange = (event: any) => {
    setSelectedFormat(event.target.value);
  };

  const handleSortChange = (event: any) => {
    setSelectedSort(event.target.value);
  };

  const handleClearClick = () => {
    setSelectedTitle('');
    setSelectedGenre('');
    setSelectedSeason('');
    setSelectedYear('');
    setSelectedFormat('');
    setSelectedSort('');
  };

  const getArgs = () => {
    let title = '';
    let genre = '';
    let season = '';
    let year = '';
    let format = '';
    let sort = '';

    let args = [
      selectedTitle.trim() !== ''
        ? (title = `search: ${JSON.stringify(selectedTitle.trim())}`)
        : (title = ''),
      selectedGenre !== ''
        ? (genre = `genre: ${JSON.stringify(selectedGenre)}`)
        : (genre = ''),
      selectedSeason !== ''
        ? (season = `season: ${selectedSeason}`)
        : (season = ''),
      /^\d{4}$/.test(selectedYear)
        ? (year = `seasonYear: ${selectedYear}`)
        : (year = ''),
      selectedFormat !== ''
        ? (format = `format: ${selectedFormat}`)
        : (format = ''),
      selectedSort !== ''
        ? (sort = `sort: ${selectedSort}`)
        : // no title to match: most popular first (also with no filters)
          selectedTitle.trim() === ''
          ? (sort = 'sort: POPULARITY_DESC')
          : (sort = ''),
      store.get('adult_content') ? '' :
      'isAdult: false'
    ].filter((item) => !(item == ''));

    return args.concat('type: ANIME').join(', ');
  }

  // id of the latest search: results of older (slower) requests are ignored
  const searchIdRef = useRef(0);

  const getSearchAnime = async (newSearch: boolean = false) => {
    if (!newSearch && !hasNextPage) return searchedAnime;

    const requestPage = newSearch ? 1 : page;
    const result = newSearch ? [] : searchedAnime;

    const anime = await searchFilteredAnime(getArgs(), viewerId, requestPage);
    const pageInfo = anime.pageInfo as PageInfo;

    setHasNextPage(pageInfo.hasNextPage);
    setPage(requestPage + 1);

    return result?.concat(animeDataToListAnimeData(anime));
  };

  const handleSearchClick = async () => {
    const searchId = ++searchIdRef.current;
    setSearching(true);

    try {
      const results = await getSearchAnime(true);
      if (searchId === searchIdRef.current) setSearchedAnime(results);
    } catch (error) {
      console.log(error);
    } finally {
      if (searchId === searchIdRef.current) setSearching(false);
    }
  };

  const hasFilters =
    selectedTitle.trim() !== '' ||
    selectedGenre !== '' ||
    selectedSeason !== '' ||
    /^\d{4}$/.test(selectedYear) ||
    selectedFormat !== '' ||
    selectedSort !== '';

  // live search: search while typing / changing filters (debounced)
  useEffect(() => {
    // nothing searched: show the most popular animes right away
    if (!hasFilters) {
      handleSearchClick();
      return;
    }

    // show loading right away, not "no results", while waiting to search
    setSearching(true);
    const timeout = setTimeout(() => handleSearchClick(), 400);
    return () => clearTimeout(timeout);
  }, [
    selectedTitle,
    selectedGenre,
    selectedSeason,
    selectedYear,
    selectedFormat,
    selectedSort,
  ]);

  const handleInputKeydown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.keyCode === 229) return;

    if (event.code === 'Enter') handleSearchClick();
  };

  const handleScroll = async (event: any) => {
    const target: HTMLDivElement = event.target;
    const position = target.scrollTop;
    const height = target.scrollHeight - target.offsetHeight;
    const current = Date.now() / 1000;

    if(Math.floor(height - position) > 1 || current - lastUpdate < 1)
      return;

    setLastUpdate(lastUpdate);

    setSearchedAnime(
      await getSearchAnime(),
    );
  };

  return (
    <div className="body-container  show-tab" onScroll={handleScroll}>
      <div className="main-container">
        <Heading text={t("Search")} />
        <main className="search">
          <div className="filters-container" onKeyDown={handleInputKeydown}>
            <div className="filter">
              <h2>
                <FontAwesomeIcon className="i" icon={faHeading} /> {t('Title')}
              </h2>
              <input
                type="text"
                id="search-page-filter-title"
                placeholder={t("Search...")}
                value={selectedTitle}
                onChange={handleTitleChange}
              />
            </div>
            <div className={`filter ${selectedGenre === '' ? '' : 'active'}`}>
              <h2>
                <FontAwesomeIcon className="i" icon={faMasksTheater} /> {t('Genre')}
              </h2>
              <select
                id="search-page-filter-genre"
                value={selectedGenre}
                onChange={handleGenreChange}
                className={selectedGenre === '' ? '' : 'active'}
              >
                {GENRES.map((genre) => (
                  <option key={genre.value} value={genre.value ?? ''}>
                    {genre.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={`filter ${selectedSeason === '' ? '' : 'active'}`}>
              <h2>
                <FontAwesomeIcon className="i" icon={faLeaf} /> {t('Season')}
              </h2>
              <div className="filter-divisor">
                <select
                  id="search-page-filter-season"
                  value={selectedSeason}
                  onChange={handleSeasonChange}
                  className={selectedSeason === '' ? '' : 'active'}
                >
                  {SEASONS.map((season) => (
                    <option key={season.value} value={season.value ?? ''}>
                      {season.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  id="search-page-filter-year"
                  placeholder={t("Year")}
                  value={selectedYear}
                  onChange={handleYearChange}
                />
              </div>
            </div>
            <div className={`filter ${selectedFormat === '' ? '' : 'active'}`}>
              <h2>
                <FontAwesomeIcon className="i" icon={faDisplay} /> {t('Format')}
              </h2>
              <select
                id="search-page-filter-format"
                value={selectedFormat}
                onChange={handleFormatChange}
                className={selectedFormat === '' ? '' : 'active'}
              >
                {FORMATS.map((format) => (
                  <option key={format.value} value={format.value ?? ''}>
                    {format.label}
                  </option>
                ))}
              </select>
            </div>
            <div className={`filter ${selectedSort === '' ? '' : 'active'}`}>
              <h2>
                <FontAwesomeIcon className="i" icon={faFilter} /> {t('Sort')}
              </h2>
              <select
                id="search-page-filter-sort"
                value={selectedSort}
                onChange={handleSortChange}
                className={selectedSort === '' ? '' : 'active'}
              >
                {SORTS.map((sort) => (
                  <option key={sort.value} value={sort.value ?? ''}>
                    {sort.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="buttons">
              {/* <div className="filter">
                <button id="search-clear" onClick={handleClearClick}>
                  {t("Clear")}
                </button>
              </div> */}
              <button id="search-clear" onClick={handleClearClick}>
                <FontAwesomeIcon className="i" icon={faTrashCan} />
              </button>
              <button id="search-submit" onClick={handleSearchClick}>
                {t("Search")}
              </button>
            </div>
          </div>
          <div className="search-results">
          {!hasFilters && (
            <h2 className="search-section-title">{t('Most popular')}</h2>
          )}
          {searching && (!searchedAnime || searchedAnime.length === 0) ? (
            <div className="search-status">
              <Dots />
            </div>
          ) : (
            hasFilters &&
            !searching &&
            searchedAnime?.length === 0 && (
              <p className="search-status">{t('No results found.')}</p>
            )
          )}
          <div className={`entries-container${searching ? ' refreshing' : ''}`}>
            {searchedAnime?.map((value, index) => (
              <AnimeEntry key={value.media.id ?? index} listAnimeData={value} />
            ))}
          </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default Tab3;
