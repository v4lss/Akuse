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

/** undefined: it is not for everyone to see */
export const mediaPresence = (
  media: Media,
  episode: number,
  episodeTitle: string | undefined,
  { state, time, duration, rate }: Playback,
) => {
  if (media.isAdult) return undefined;
  const start = Date.now() - (time / rate) * 1000;
  return {
    kind: media.format === 'MUSIC' ? 'listening' : 'watching',
    details: fit(getTitle(media)),
    state: fit(
      [
        state === 'paused' && t('Paused ({time})', { time: formatTime(time) }),
        isSingle(media)
          ? getParsedFormat(media.format)
          : t('Episode {n}', { n: episode }),
        episodeTitle,
      ]
        .filter(Boolean)
        .join(' · '),
    ),
    // Discord cannot stop its clock: it only gets one while the video moves
    ...(state === 'playing' && {
      startTimestamp: start,
      endTimestamp: start + (duration / rate) * 1000,
    }),
    largeImageKey:
      media.coverImage?.extraLarge ?? media.coverImage?.large ?? 'icon',
    smallImageKey: 'icon',
    url: media.siteUrl,
    buttons: buttons(),
  };
};
