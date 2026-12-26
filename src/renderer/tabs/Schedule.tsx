import './styles/Schedule.css';

import {
  faChevronLeft,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMemo, useState } from 'react';

import {
  getAiredAnime,
  LIGHT_MEDIA_DATA,
} from '../../modules/anilist/anilistApi';
import { getLocale, t } from '../../modules/i18n';
import { isChinese } from '../../modules/utils';
import { inLibrary } from '../../modules/watching';
import { AiringSchedule } from '../../types/anilistGraphQLTypes';
import AnimeEntry from '../components/AnimeEntry';
import { Section } from '../components/AnimeSection';
import Notice from '../components/Notice';
import useLoad from '../hooks/useLoad';

/** weekday of today, from Monday */
const today = () => (new Date().getDay() + 6) % 7;

/** 00:00 of a day, counted from the Monday of this week */
const dayStart = (day: number) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - today() + day);
  return date;
};

const MAX_PAGES = 12;

/** every episode that airs in a week, in order */
const loadWeek = async (from: Date, to: Date) => {
  const [start, end] = [from, to].map((date) => date.getTime() / 1000);
  const fetchPage = (page: number) =>
    getAiredAnime(null, 50, end - start, end, page, LIGHT_MEDIA_DATA);

  // a week usually fits in 3 pages: ask for them at the same time
  const pages = await Promise.all([1, 2, 3].map(fetchPage));
  while (
    pages[pages.length - 1].pageInfo.hasNextPage &&
    pages.length < MAX_PAGES
  )
    pages.push(await fetchPage(pages.length + 1));

  // the same episode can come in two pages
  const episodes = new Map<string, AiringSchedule>();
  pages
    .flatMap(({ airingSchedules }) => airingSchedules)
    .filter(({ media, airingAt }) => media && airingAt >= start)
    .forEach((entry) =>
      episodes.set(`${entry.media!.id}-${entry.episode}`, entry),
    );
  return [...episodes.values()].sort((a, b) => a.airingAt - b.airingAt);
};

const Schedule = () => {
  const [week, setWeek] = useState(0);
  const [day, setDay] = useState(today);
  const [mine, setMine] = useState(false);

  const days = useMemo(
    () => Array.from({ length: 8 }, (_, index) => dayStart(week * 7 + index)),
    [week],
  );
  const { data, failed, reload } = useLoad(
    `schedule ${days[0].getTime()}`,
    () => loadWeek(days[0], days[7]),
  );
  const airingOn = (index: number) =>
    data?.filter(
      ({ airingAt, media }) =>
        airingAt * 1000 >= days[index].getTime() &&
        airingAt * 1000 < days[index + 1].getTime() &&
        // a Chinese one, only if the viewer has it
        (!(mine || isChinese(media!)) || inLibrary(media!.id!)),
    );

  const changeWeek = (next: number) => {
    setWeek(next);
    setDay(next === 0 ? today() : 0);
  };

  const shown = airingOn(day);
  const now = Date.now() / 1000;
  const aired = shown?.filter(({ airingAt }) => airingAt <= now);
  const later = shown?.filter(({ airingAt }) => airingAt > now);
  const time = (airingAt: number) =>
    new Date(airingAt * 1000).toLocaleTimeString(getLocale(), {
      hour: 'numeric',
      minute: '2-digit',
    });
  const covers = (list?: AiringSchedule[]) => (
    <div className="covers">
      {list
        ? list.map(({ media, episode, airingAt }) => (
            <AnimeEntry
              key={`${media!.id}-${episode}`}
              listAnimeData={{
                id: null,
                mediaId: null,
                progress: null,
                media: media!,
              }}
              info={`${time(airingAt)} · ${t('Episode {n}', { n: episode })}`}
            />
          ))
        : Array.from({ length: 16 }, (_, index) => <AnimeEntry key={index} />)}
    </div>
  );

  return (
    <main className="body-container">
      <header>
        <h1>{t('Schedule')}</h1>
        <div className="week">
          <button
            type="button"
            className="icon-button"
            aria-label={t('Previous week')}
            onClick={() => changeWeek(week - 1)}
          >
            <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" />
          </button>
          <span aria-live="polite">
            {new Intl.DateTimeFormat(getLocale(), {
              day: 'numeric',
              month: 'long',
            }).formatRange(days[0], days[6])}
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label={t('Next week')}
            onClick={() => changeWeek(week + 1)}
          >
            <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />
          </button>
          {week !== 0 && (
            <button
              type="button"
              className="button"
              onClick={() => changeWeek(0)}
            >
              {t('This week')}
            </button>
          )}
        </div>
        <label className="only-mine">
          {t('Only what I follow')}
          <input
            type="checkbox"
            className="switch"
            checked={mine}
            onChange={() => setMine(!mine)}
          />
        </label>
      </header>

      <div className="days" role="group" aria-label={t('Day')}>
        {days.slice(0, 7).map((date, index) => (
          <button
            key={date.getTime()}
            type="button"
            aria-pressed={index === day}
            onClick={() => setDay(index)}
          >
            {(['long', 'short'] as const).map((weekday) => (
              <span key={weekday} className={`weekday ${weekday}`}>
                {week === 0 && index === today()
                  ? t('Today')
                  : date.toLocaleDateString(getLocale(), { weekday })}
              </span>
            ))}
            <span className="number">{date.getDate()}</span>
            <span className="count">
              {data &&
                t(airingOn(index)!.length === 1 ? '1 episode' : '{n} episodes', {
                  n: airingOn(index)!.length,
                })}
            </span>
          </button>
        ))}
      </div>

      {failed ? (
        <Notice
          title={t('AniList is not answering')}
          text={t(
            'The dates come from there. Check your connection, or try again in a minute.',
          )}
          onRetry={reload}
        />
      ) : shown?.length === 0 ? (
        <Notice
          title={t(
            mine ? 'Nothing you follow airs this day' : 'Nothing airs this day',
          )}
        />
      ) : aired?.length && later?.length ? (
        <>
          <Section title={t('Already out')}>{covers(aired)}</Section>
          <Section title={t('Later today')}>{covers(later)}</Section>
        </>
      ) : (
        covers(shown)
      )}
    </main>
  );
};

export default Schedule;
