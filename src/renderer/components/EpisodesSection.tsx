import { faPlay } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Store from 'electron-store';
import { useEffect, useRef, useState } from 'react';

import type { Episodes } from '../../modules/episodesInfo';
import { getAnimeHistory } from '../../modules/history';
import { t } from '../../modules/i18n';
import {
  airingDate,
  getAvailableEpisodes,
  parseAirdate,
} from '../../modules/utils';
import { isWatched } from '../../modules/watching';
import { Media } from '../../types/anilistGraphQLTypes';
import { Section } from './AnimeSection';
import Select from './Select';

const STORE = new Store();
const PER_PAGE = 48;

interface EpisodesSectionProps {
  media: Media;
  episodes?: Episodes;
  /** picture for the episodes that have none */
  art?: string;
  /** episodes watched, from the first one */
  watched: number;
  /** the one that is played next */
  current: number;
  onPlay: (episode: number) => void;
}

/** every episode: a press plays it */
const EpisodesSection: React.FC<EpisodesSectionProps> = ({
  media,
  episodes,
  art,
  watched,
  current,
  onPlay,
}) => {
  const available = getAvailableEpisodes(media) ?? 0;
  const pages = Math.ceil(available / PER_PAGE);
  const [page, setPage] = useState(() =>
    Math.max(0, Math.min(pages - 1, Math.floor((current - 1) / PER_PAGE))),
  );
  const history = getAnimeHistory(media.id!)?.history ?? {};
  const isSeen = (episode: number) =>
    episode <= watched || isWatched(history[episode]);

  // an episode was watched: its page may not be the one with the next
  const before = useRef(current);
  useEffect(() => {
    if (before.current !== current)
      setPage(
        Math.max(0, Math.min(pages - 1, Math.floor((current - 1) / PER_PAGE))),
      );
    before.current = current;
  }, [current]);

  const first = page * PER_PAGE + 1;
  const last = Math.min(available, first + PER_PAGE - 1);
  const next = media.nextAiringEpisode;
  const waiting =
    next?.airingAt && next.airingAt * 1000 > Date.now() ? next : null;
  const hideUnseen = STORE.get('hide_unseen') as boolean;

  if (!available && !waiting) return null;

  return (
    <Section
      title={t('Episodes')}
      aside={
        pages > 1 && (
          <Select
            ariaLabel={t('Episodes')}
            options={Array.from({ length: pages }, (_, index) => ({
              label: t('{from} to {to}', {
                from: index * PER_PAGE + 1,
                to: Math.min(available, (index + 1) * PER_PAGE),
              }),
              value: index,
            }))}
            selectedValue={page}
            onChange={setPage}
          />
        )
      }
    >
      <div className="covers stills">
        {Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => {
          const episode = first + index;
          const info = episodes?.[episode];
          const seen = isSeen(episode);
          const hidden = hideUnseen && !seen;
          const title = !hidden && (info?.title?.es ?? info?.title?.en);
          const entry = history[episode];
          const picture = (!hidden && info?.image) || art;
          const minutes = Number(info?.length) || media.duration;
          return (
            <button
              key={episode}
              type="button"
              className="card still"
              // the one the main button plays
              aria-current={episode === current ? 'true' : undefined}
              onClick={() => onPlay(episode)}
            >
              <span className="picture">
                {picture && (
                  <img
                    src={picture}
                    alt=""
                    width={400}
                    height={225}
                    loading="lazy"
                    onError={({ currentTarget }) => {
                      if (art && currentTarget.src !== art)
                        currentTarget.src = art;
                    }}
                  />
                )}
                <span className="tag number">{episode}</span>
                {(seen || !!entry?.duration) && (
                  <span
                    className="strip long"
                    role="img"
                    aria-label={t(seen ? 'Watched' : 'Started')}
                    style={
                      {
                        '--done': seen ? 1 : entry.time / entry.duration!,
                        '--total': 1,
                      } as React.CSSProperties
                    }
                  />
                )}
              </span>
              <span className="corner">
                <span className="play">
                  <FontAwesomeIcon icon={faPlay} aria-hidden="true" />
                </span>
              </span>
              <span className="title">
                {title || t('Episode {n}', { n: episode })}
              </span>
              <span className="info">
                {[
                  minutes && `${minutes} min`,
                  info?.airdate && parseAirdate(info.airdate),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {!hidden && info?.summary && (
                <span className="summary">{info.summary}</span>
              )}
            </button>
          );
        })}

        {waiting && page >= pages - 1 && (
          <div className="card still">
            <span className="picture blank">{waiting.episode}</span>
            <span className="title">
              {t('Episode {n}', { n: waiting.episode })}
            </span>
            <span className="info">
              {t('Airs {date}', { date: airingDate(waiting.airingAt) })}
            </span>
          </div>
        )}
      </div>
    </Section>
  );
};

export default EpisodesSection;
