import './styles/Library.css';

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { isAkuseAccount, listEntry, onListChange } from '../../modules/akuseAccount';
import { onHistoryChange } from '../../modules/history';
import { t } from '../../modules/i18n';
import { getTitle } from '../../modules/utils';
import { loadLibrary, progressLabel } from '../../modules/watching';
import { MediaListStatus } from '../../types/anilistGraphQLTypes';
import AnimeEntry from '../components/AnimeEntry';
import Choice from '../components/Choice';
import { LIST_STATUSES } from '../components/ListStatus';
import Notice from '../components/Notice';
import Select from '../components/Select';
import useLoad from '../hooks/useLoad';

type Shown = MediaListStatus | 'ALL';
type Order = 'recent' | 'title' | 'score';

/** what the tabs that are always there say with nothing in them */
const EMPTY: Partial<Record<Shown, string>> = {
  CURRENT: t('What you start watching appears here.'),
  PLANNING: t('Save an anime for later from its page, with "Add to my list".'),
  COMPLETED: t('What you finish appears here.'),
};

/** everything the viewer watched or wants to watch */
const Library = () => {
  const { data, failed, reload } = useLoad('library', loadLibrary);
  const [status, setStatus] = useState<Shown>('ALL');
  const [order, setOrder] = useState<Order>('recent');
  const [title, setTitle] = useState('');

  useEffect(() => {
    const stop = [onListChange, onHistoryChange].map((on) => on(reload));
    return () => stop.forEach((off) => off());
  }, []);

  const tabs = useMemo(() => {
    // what was watched on this device, without an account, has no status
    if (!isAkuseAccount() || data?.every(({ media }) => !listEntry(media.id!)))
      return [];
    const count = (value: MediaListStatus) =>
      data?.filter(({ media }) => listEntry(media.id!)?.status === value).length;
    return LIST_STATUSES.map((option) => ({ ...option, count: count(option.value) })).filter(
      ({ value, count }) => count || EMPTY[value],
    );
  }, [data]);
  // the last one of a status moved to another: its tab is gone
  const tab = tabs.find(({ value }) => value === status);
  const current = tab?.value ?? 'ALL';

  const words = title.trim().toLowerCase();
  const shown = data?.filter(
    ({ media }) =>
      (current === 'ALL' || listEntry(media.id!)?.status === current) &&
      (!words ||
        [getTitle(media), ...Object.values(media.title ?? {})].some((name) =>
          name?.toLowerCase().includes(words),
        )),
  );
  if (order === 'title')
    shown?.sort((a, b) => getTitle(a.media).localeCompare(getTitle(b.media)));
  if (order === 'score')
    shown?.sort(
      (a, b) =>
        (listEntry(b.media.id!)?.score ?? 0) - (listEntry(a.media.id!)?.score ?? 0),
    );

  if (failed || data?.length === 0)
    return (
      <main className="body-container">
        <header>
          <h1>{t('My list')}</h1>
        </header>
        {failed ? (
          <Notice
            title={t('Your list could not be loaded')}
            text={t('Your account or AniList is not answering. Check your connection, or try again in a minute.')}
            onRetry={reload}
          />
        ) : (
          <Notice
            title={t('Your list is empty')}
            text={t('What you watch or add stays here, with the episode you are on.')}
          >
            <Link className="button primary" to="/catalog">
              {t('Choose something to watch')}
            </Link>
            {!isAkuseAccount() && (
              <Link className="button" to="/profile">
                {t('Log in or create an account')}
              </Link>
            )}
          </Notice>
        )}
      </main>
    );

  return (
    <main className="body-container library">
      <header>
        <h1>{t('My list')}</h1>
        <div className="filters">
          <input
            type="search"
            className="input"
            aria-label={t('Find in your list')}
            placeholder={t('Find in your list')}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Select
            ariaLabel={t('Sort')}
            options={[
              { label: t('Latest first'), value: 'recent' },
              { label: t('By title'), value: 'title' },
              ...(isAkuseAccount() ? [{ label: t('By your score'), value: 'score' }] : []),
            ]}
            selectedValue={order}
            onChange={setOrder}
          />
        </div>
        {!!tabs.length && (
          <Choice<Shown>
            label={t('Status')}
            value={current}
            onChange={setStatus}
            options={[
              { label: t('All'), value: 'ALL' as Shown, count: data?.length },
              ...tabs,
            ].map(({ label, value, count }) => ({
              value,
              label: (
                <>
                  {label} <small>{count}</small>
                </>
              ),
            }))}
          />
        )}
      </header>

      {!isAkuseAccount() && data && (
        <p className="only-here">
          {t('This list is only on this device.')}{' '}
          <Link className="link" to="/profile">
            {t('Create an account to have it anywhere')}
          </Link>
        </p>
      )}

      {shown?.length === 0 && (words || !tab) ? (
        <Notice title={t('Nothing in your list is called that')} />
      ) : shown?.length === 0 ? (
        <Notice title={t('Nothing in {tab} yet', { tab: tab!.label })} text={EMPTY[current]}>
          <Link className="button primary" to="/catalog">
            {t('Choose something to watch')}
          </Link>
        </Notice>
      ) : (
        <div className="covers">
          {shown
            ? shown.map((entry) => (
                <AnimeEntry
                  key={entry.media.id}
                  listAnimeData={entry}
                  info={progressLabel(entry.media)}
                />
              ))
            : Array.from({ length: 16 }, (_, index) => <AnimeEntry key={index} />)}
        </div>
      )}
    </main>
  );
};

export default Library;
