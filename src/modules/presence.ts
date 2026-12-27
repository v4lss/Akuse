import { RELEASES_URL } from '../constants/utils';
import type { Media } from '../types/anilistGraphQLTypes';
import { t } from './i18n';
import {
  formatTime,
  getParsedFormat,
  getRandomDiscordPhrase,
  getTitle,
  isSingle,
} from './utils';

/** What Discord shows of akuse, in a card that anyone can see on the profile. */

export interface Playback {
  state: 'playing' | 'paused' | 'loading';
  time: number;
  duration: number;
  rate: number;
}

// Discord turns down the whole card if one text has fewer than 2 characters,
// spaces not counted, or more than 128
const fit = (text: string) => text.padEnd(2, '\u3164').slice(0, 128);

const buttons = () => [{ label: t('Download Akuse'), url: RELEASES_URL }];

/** nothing is playing */
export const idlePresence = () => ({
  kind: 'idle',
  details: t('Choosing what to watch'),
  state: getRandomDiscordPhrase(),
  startTimestamp: Date.now(),
  largeImageKey: 'icon',
  buttons: buttons(),
});

/** adult anime goes without its names, cover and link: anyone can see the card */
export const mediaPresence = (
  media: Media,
  episode: number,
  episodeTitle?: string,
  { state, time, duration, rate }: Playback = {
    state: 'loading',
    time: 0,
    duration: 0,
    rate: 1,
  },
) => {
  const start = Date.now() - (time / rate) * 1000;
  return {
    kind: media.format === 'MUSIC' ? 'listening' : 'watching',
    ...(media.isAdult
      ? { details: t('An anime'), largeImageKey: 'icon' }
      : {
          details: fit(getTitle(media)),
          largeImageKey:
            media.coverImage?.extraLarge ?? media.coverImage?.large ?? 'icon',
          smallImageKey: 'icon',
          url: media.siteUrl,
        }),
    state: fit(
      [
        state === 'paused' && t('Paused ({time})', { time: formatTime(time) }),
        isSingle(media)
          ? getParsedFormat(media.format)
          : t('Episode {n}', { n: episode }),
        !media.isAdult && episodeTitle,
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    // Discord cannot stop its clock: it only gets one while the video moves
    ...(state === 'playing' && {
      startTimestamp: start,
      endTimestamp: start + (duration / rate) * 1000,
    }),
    buttons: buttons(),
  };
};
