import axios from 'axios';

import { EPISODES_INFO_URL } from '../constants/utils';
import type { EpisodeInfo } from '../types/types';
import { getLanguage } from './i18n';
import { getUrlByCoverType } from './utils';

/** Pictures, titles and summaries of the episodes, and the anime's art (ani.zip). */

export type Episodes = Record<string, EpisodeInfo>;

interface AnimeExtras {
  episodes?: Episodes;
  fanart?: string;
}

const cache = new Map<number, Promise<AnimeExtras>>();

/** ani.zip writes "I`ll" and signs the summaries: "(Source: Crunchyroll)" */
export const tidyText = (text: string) =>
  text.replace(/`/g, "'").replace(/\s*\(?(Source|Fuente):[^]*$/, '');

const tidy = ({ title, summary, ...info }: EpisodeInfo): EpisodeInfo => ({
  ...info,
  title: {
    es: getLanguage() === 'es' ? title?.es : undefined,
    en: title?.en && tidyText(title.en),
  },
  summary: summary && tidyText(summary),
});

/** never fails: an anime without these shows its cover and numbers */
export const getAnimeExtras = (anilistId: number): Promise<AnimeExtras> => {
  if (!cache.has(anilistId))
    cache.set(
      anilistId,
      axios.get(`${EPISODES_INFO_URL}${anilistId}`).then(
        ({ data }) => ({
          episodes:
            data?.episodes &&
            Object.fromEntries(
              Object.entries<EpisodeInfo>(data.episodes).map(([number, info]) => [
                number,
                tidy(info),
              ]),
            ),
          fanart: data?.images && (getUrlByCoverType(data.images, 'fanart') ?? undefined),
        }),
        (error) => {
          // a 404 is an answer; without connection it is asked again
          if (!error?.response) cache.delete(anilistId);
          return {};
        },
      ),
    );
  return cache.get(anilistId)!;
};
