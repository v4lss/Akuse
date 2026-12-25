import './styles/Tab5.css';

import {
  faChevronLeft,
  faChevronRight,
  faCircleCheck,
  faClock,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Store from 'electron-store';
import { useEffect, useMemo, useState } from 'react';
import { Dots } from 'react-activity';

import {
  getAiredAnime,
  LIGHT_MEDIA_DATA,
} from '../../modules/anilist/anilistApi';
import { getLocale, t } from '../../modules/i18n';
import { AiringSchedule } from '../../types/anilistGraphQLTypes';
import { ListAnimeData } from '../../types/anilistAPITypes';
import AnimeEntry from '../components/AnimeEntry';
import Heading from '../components/Heading';

const STORE = new Store();
const DAY = 86400;
const MAX_PAGES = 12;

// weeks already loaded in this session (opening the tab again is instant)
const weekCache = new Map<string, AiringSchedule[]>();

interface Tab5Props {
  viewerId: number | null;
}

/** Monday 00:00 (local time) of the week `offset` weeks from now */
const getWeekStart = (offset: number) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  const daysSinceMonday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - daysSinceMonday + offset * 7);
  return date;
};

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const Tab5: React.FC<Tab5Props> = ({ viewerId }) => {
  const [weekOffset, setWeekOffset] = useState<number>(0);
  const [selectedDay, setSelectedDay] = useState<number>(
    (new Date().getDay() + 6) % 7,
  );
  const [schedules, setSchedules] = useState<AiringSchedule[] | null>(null);
  const [error, setError] = useState<boolean>(false);
  const [onlyMyList, setOnlyMyList] = useState<boolean>(false);

  const logged = STORE.get('logged') as boolean;
  const weekStart = useMemo(() => getWeekStart(weekOffset), [weekOffset]);

  useEffect(() => {
    let cancelled = false;

    const fetchWeek = async () => {
      setSchedules(null);
      setError(false);

      const start = Math.floor(weekStart.getTime() / 1000);
      const end = start + 7 * DAY;
      const all: AiringSchedule[] = [];

      const cacheKey = `${start}-${viewerId}-${STORE.get('adult_content')}`;
      const cached = weekCache.get(cacheKey);
      if (cached) {
        setSchedules(cached);
        return;
      }

      const fetchPage = (page: number) =>
        getAiredAnime(viewerId, 50, 7 * DAY, end, page, LIGHT_MEDIA_DATA);

      try {
        // a week usually fits in 3 pages: ask for them at the same time
        const firstPages = await Promise.all(
          [1, 2, 3].map((page) => fetchPage(page)),
        );
        firstPages.forEach((data) => all.push(...data.airingSchedules));

        let hasNextPage = firstPages[2].pageInfo.hasNextPage;
        for (let page = 4; hasNextPage && page <= MAX_PAGES; page++) {
          const data = await fetchPage(page);
          all.push(...data.airingSchedules);
          hasNextPage = data.pageInfo.hasNextPage;
        }
      } catch (err) {
        console.log(err);
        if (!cancelled) setError(true);
        return;
      }

      if (cancelled) return;

      // keep one entry per anime and episode, ordered by airing time
      const unique = new Map<string, AiringSchedule>();
      for (const schedule of all) {
        if (!schedule.media || schedule.airingAt < start) continue;
        unique.set(`${schedule.media.id}-${schedule.episode}`, schedule);
      }
      const sorted = [...unique.values()].sort(
        (a, b) => a.airingAt - b.airingAt,
      );
      weekCache.set(cacheKey, sorted);
      setSchedules(sorted);
    };

    fetchWeek();
    return () => {
      cancelled = true;
    };
  }, [weekStart, viewerId]);

  const days = useMemo(
    () =>
      [...Array(7)].map((_, index) => {
        const date = new Date(weekStart);
        date.setDate(weekStart.getDate() + index);
        return date;
      }),
    [weekStart],
  );

  const daySchedules = useMemo(() => {
    if (!schedules) return null;
    const day = days[selectedDay];
    return schedules.filter(
      (schedule) =>
        sameDay(new Date(schedule.airingAt * 1000), day) &&
        (!onlyMyList || schedule.media?.mediaListEntry),
    );
  }, [schedules, days, selectedDay, onlyMyList]);

  const countForDay = (day: Date) =>
    schedules?.filter(
      (schedule) =>
        sameDay(new Date(schedule.airingAt * 1000), day) &&
        (!onlyMyList || schedule.media?.mediaListEntry),
    ).length ?? 0;

  const locale = getLocale();
  const now = Date.now() / 1000;
  const today = new Date();

  const formatTime = (timestamp: number) =>
    new Date(timestamp * 1000).toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
    });

  const changeWeek = (offset: number) => {
    setWeekOffset(offset);
    setSelectedDay(offset === 0 ? (new Date().getDay() + 6) % 7 : 0);
  };

  const weekLabel = `${days[0].toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
  })} – ${days[6].toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
  })}`;

  return (
    <div className="body-container show-tab">
      <div className="main-container lifted schedule-page">
        <main>
          <Heading text={t('Weekly Schedule')} />

          <div className="schedule-toolbar">
            <div className="schedule-week-nav">
              <button
                type="button"
                className="schedule-nav"
                onClick={() => changeWeek(weekOffset - 1)}
                aria-label={t('Previous week')}
              >
                <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" />
              </button>
              <span className="schedule-week">{weekLabel}</span>
              <button
                type="button"
                className="schedule-nav"
                onClick={() => changeWeek(weekOffset + 1)}
                aria-label={t('Next week')}
              >
                <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />
              </button>
            </div>
            {weekOffset !== 0 && (
              <button
                type="button"
                className="schedule-today"
                onClick={() => changeWeek(0)}
              >
                {t('This week')}
              </button>
            )}

            {logged && (
              <div className="schedule-filter">
                <label htmlFor="schedule-only-my-list">{t('Only my list')}</label>
                <label className="switch">
                  <input
                    id="schedule-only-my-list"
                    type="checkbox"
                    checked={onlyMyList}
                    onChange={() => setOnlyMyList(!onlyMyList)}
                  />
                  <span className="slider round"></span>
                </label>
              </div>
            )}
          </div>

          <div className="schedule-days">
            {days.map((day, index) => (
              <button
                type="button"
                key={index}
                aria-pressed={index === selectedDay}
                className={`schedule-day${index === selectedDay ? ' active' : ''}${
                  sameDay(day, today) ? ' today' : ''
                }`}
                onClick={() => setSelectedDay(index)}
              >
                <span className="weekday">
                  {capitalize(
                    day.toLocaleDateString(locale, { weekday: 'long' }),
                  )}
                </span>
                <span className="date">
                  {sameDay(day, today)
                    ? t('Today')
                    : day.toLocaleDateString(locale, {
                        day: 'numeric',
                        month: 'short',
                      })}
                </span>
                {schedules && <span className="count">{countForDay(day)}</span>}
              </button>
            ))}
          </div>

          {error && (
            <p className="schedule-empty">{t('Could not load the schedule.')}</p>
          )}

          {!daySchedules && !error ? (
            <div className="schedule-loading">
              <Dots />
            </div>
          ) : daySchedules && daySchedules.length === 0 ? (
            <p className="schedule-empty">{t('Nothing airs this day.')}</p>
          ) : (
            <div className="entries-container">
              {daySchedules?.map((schedule) => {
                const aired = schedule.airingAt <= now;
                const listAnimeData: ListAnimeData = {
                  id: null,
                  mediaId: null,
                  progress: null,
                  media: schedule.media!,
                };

                return (
                  <div
                    className="schedule-item"
                    key={`${schedule.media?.id}-${schedule.episode}`}
                  >
                    <div className={`schedule-badge${aired ? ' aired' : ''}`}>
                      <FontAwesomeIcon icon={aired ? faCircleCheck : faClock} />
                      <span>
                        {aired
                          ? t('Aired')
                          : t('Airs at {time}', {
                              time: formatTime(schedule.airingAt),
                            })}
                      </span>
                      <span className="episode">
                        {t('Ep. {n}', { n: schedule.episode })}
                      </span>
                    </div>
                    <AnimeEntry listAnimeData={listAnimeData} />
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default Tab5;
