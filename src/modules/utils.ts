import { AnimeData, ListAnimeData } from '../types/anilistAPITypes';
import {
  AiringSchedule,
  Media,
  MediaFormat,
  MediaStatus,
  MediaTypes,
  RelationType,
  RelationTypes,
} from '../types/anilistGraphQLTypes';
import { getLocale, t } from './i18n';

const DISCORD_PHRASES: string[] = [
  'On a trip with the Survey Corps.',
  'Honing Nen abilities.',
  'Getting the Hunter License.',
  'Looking for the One Piece.',
  'Training to become the Hokage.',
  'On a mission with the Hashiras.',
  'Eating apples with Ryuk.',
  'Exploring The Abyss.',
  'Training with Saitama.',
  'Rebuilding civilization.',
  'Playing poker in Egypt.',
  'Watching a movie with Makima.',
  'Attempting to summon Mahoraga.',
  'Fighting aliens with turbo-granny.',
  'Entering the flow state with Rin.',
  'Planning the perfect move with L.',
  'Collecting cards in Greed Island.',
];

export const getRandomDiscordPhrase = (): string =>
  t(DISCORD_PHRASES[Math.floor(Math.random() * DISCORD_PHRASES.length)]);

export const getCacheId = (
  animeSearch: string,
  episode: number,
  dubbed: boolean,
): string => `${animeSearch}-${episode}-${dubbed ? 'dub' : 'sub'}`;

export const airingDataToListAnimeData = (
  airingScheduleData: AiringSchedule[],
): ListAnimeData[] => {
  return airingScheduleData.map((value) => {
    return {
      id: null,
      mediaId: null,
      progress: null,
      media: value.media as Media,
    };
  });
};

export const animeDataToListAnimeData = (
  animeData: AnimeData,
): ListAnimeData[] => {
  if (animeData?.media) {
    let data: ListAnimeData[] = [];

    animeData.media.forEach((media) => {
      data.push({
        id: null,
        mediaId: null,
        progress: null,
        media: media,
      });
    });

    return data;
  }

  return [];
};

/** Chinese animation, which AniList lists next to anime. Akuse does not offer it */
export const isChinese = ({ countryOfOrigin }: Media) => countryOfOrigin === 'CN';

/** what people who watched an anime also recommend */
export const recommendedOf = ({ recommendations }: Media): ListAnimeData[] =>
  (recommendations?.nodes ?? [])
    .filter(({ mediaRecommendation: media }) => media && !isChinese(media))
    .map(
      ({ mediaRecommendation: media }) =>
        ({ id: null, mediaId: null, media }) as ListAnimeData,
    );

/**
 * Gets the anime title (english or romaji)
 *
 * @param {*} animeEntry
 * @returns title
 */
export const getTitle = (animeEntry: Media): string => {
  if (!animeEntry.title) return '';

  if (animeEntry.title.english) {
    return animeEntry.title.english;
  } else if (animeEntry.title.romaji) {
    return animeEntry.title.romaji;
  } else {
    return '';
  }
};

/**
 * Gets english, romaji and synonyms and combines them into an array
 *
 * @param {*} animeEntry
 * @returns anime titles
 */
export const getTitlesAndSynonyms = (animeEntry: Media): string[] => {
  var animeTitles: string[] = [];

  if (!animeEntry.title) return animeTitles;

  if (animeEntry.title.romaji) animeTitles.push(animeEntry.title.romaji);
  if (animeEntry.title.english) animeTitles.push(animeEntry.title.english);

  return !animeEntry.synonyms
    ? animeTitles
    : animeTitles.concat(Object.values(animeEntry.synonyms));
};

const getRelated =
  (type: RelationType) =>
  ({ relations }: Media): Media | null =>
    relations?.edges.find(
      ({ relationType, node }) =>
        relationType === type && node.type === MediaTypes.Anime,
    )?.node ?? null;

export const getSequel = getRelated(RelationTypes.Sequel);
export const getPrequel = getRelated(RelationTypes.Prequel);

/**
 * Gets the anime available episodes number from 'episodes' or 'nextAiringEpisode'
 *
 * @param {*} animeEntry
 * @returns available episodes number
 */
export const getAvailableEpisodes = (animeEntry: Media) => {
  const next = animeEntry.nextAiringEpisode;
  if (next == null)
    return animeEntry.episodes == null
      ? animeEntry.airingSchedule?.edges &&
          animeEntry.airingSchedule?.edges[
            animeEntry.airingSchedule.edges.length - 1
          ]?.node?.episode
      : animeEntry.episodes;
  // data saved some time ago (history): that episode is out by now
  const aired = !!next.airingAt && next.airingAt * 1000 < Date.now();
  return aired ? next.episode : next.episode - 1;
};

/**
 * Gets the anime user status
 *
 * @param {*} animeEntry
 * @returns user status
 */
export const getUserStatus = (animeEntry: Media) =>
  animeEntry.mediaListEntry == null ? '' : animeEntry.mediaListEntry.status;

/**
 * Gets the user anime score
 *
 * @param {*} animeEntry
 * @returns anime score
 */
export const getScore = (animeEntry: Media) =>
  animeEntry.mediaListEntry == null ? -1 : animeEntry.mediaListEntry.score;

/**
 * Returns whether an anime is available or not
 *
 * @param {*} animeEntry
 * @returns
 */
export const isAnimeAvailable = (animeEntry: Media) => {
  if (!animeEntry.status) return false;

  return (
    animeEntry.status === 'NOT_YET_RELEASED' ||
    animeEntry.status === 'CANCELLED'
  );
};

export const getMediaListId = (animeEntry: Media) =>
  animeEntry.mediaListEntry == null ? -1 : animeEntry.mediaListEntry.id;

/** a movie or a song: one video, without episodes to count or choose */
export const isSingle = ({ format }: Media) =>
  format === 'MOVIE' || format === 'MUSIC';

/** YouTube's id of the video of a song */
export const getVideoId = ({ trailer }: Media) =>
  trailer?.site === 'youtube' ? trailer.id : undefined;

/**
 * Parses anime status into a better human-readable name
 *
 * @param {*} status
 * @returns
 */
export const getParsedStatus = (status: MediaStatus | undefined) => {
  switch (status) {
    case 'FINISHED':
      return t('Finished');
    case 'RELEASING':
      return t('Releasing');
    case 'NOT_YET_RELEASED':
      return t('Unreleased');
    case 'CANCELLED':
      return t('Cancelled');
    case 'HIATUS':
      return t('Discontinued');
    default:
      return '?';
  }
};

/**
 * Parses anime format into a better human-readable name
 *
 * @param {*} status
 * @returns
 */
export const getParsedFormat = (
  format: MediaFormat | RelationType | undefined,
) => {
  switch (format) {
    case 'TV':
      return t('TV Show');
    case 'TV_SHORT':
      return t('TV Short');
    case 'MOVIE':
      return t('Movie');
    case 'SPECIAL':
      return t('Special');
    case 'OVA':
      return t('OVA');
    case 'ONA':
      return t('ONA');
    case 'MUSIC':
      return t('Music');
    /* Lazy related */
    case 'SEQUEL':
      return t('Sequel');
    case 'PREQUEL':
      return t('Prequel');
    case 'CHARACTER':
      return t('Character');
    case 'ALTERNATIVE':
      return t('Alternative');
    case 'SIDE_STORY':
      return t('Side Story');
    case 'PARENT':
      return t('Parent');
    case 'SPIN_OFF':
      return t('Spin Off');
    case 'ADAPTATION':
      return t('Adaptation');
    default:
      return '?';
  }
};

/**
 * Capitalizes the first letter of a string
 *
 * @param {*} string
 * @returns parsed string
 */
export const capitalizeFirstLetter = (string: string) =>
  string.toLowerCase().charAt(0).toUpperCase() + string.toLowerCase().slice(1);

/**
 * parses airdate in a better human readable format
 *
 * @param airdate
 * @returns parsed airdate
 */
export const parseAirdate = (airdate: string) =>
  // at midday: a date alone is midnight in London, the day before in America
  new Date(`${airdate}T12:00`).toLocaleDateString(getLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/**
 * parses anime titles for episode url searching
 *
 * @param animeEntry
 * @returns parsed anime titles
 */
export const getParsedAnimeTitles = (animeEntry: Media): string[] => {
  let animeTitles = getTitlesAndSynonyms(animeEntry);

  animeTitles.forEach((title) => {
    if (title.includes('Season '))
      animeTitles.push(title.replace('Season ', ''));
    if (title.includes('Season ') && title.includes('Part '))
      animeTitles.push(title.replace('Season ', '').replace('Part ', ''));
    if (title.includes('Part ')) animeTitles.push(title.replace('Part ', ''));
    if (title.includes(':')) animeTitles.push(title.replace(':', ''));
    if (title.includes('(') && title.includes(')'))
      // hunter x hunter
      animeTitles.push(title.replace('(', '').replace(')', ''));
  });

  return animeTitles;
};

export const formatTime = (time: number) => {
  let seconds: any = Math.floor(time % 60),
    minutes: any = Math.floor(time / 60) % 60,
    hours: any = Math.floor(time / 3600);
  seconds = seconds < 10 ? `0${seconds}` : seconds;
  minutes = minutes < 10 ? `0${minutes}` : minutes;
  hours = hours < 10 ? `0${hours}` : hours;
  if (hours == 0) {
    return `${minutes}:${seconds}`;
  }
  return `${hours}:${minutes}:${seconds}`;
};

export const getUrlByCoverType = (
  images: { coverType: string; url: string }[],
  coverType: string,
): string | undefined => {
  const image = images.find(
    (img) => img.coverType.toLowerCase() === coverType.toLowerCase(),
  );
  return image ? image.url : undefined;
};

export const doSomethingToIFrame = (
  iFrame: HTMLIFrameElement,
  func: 'stopVideo' | 'playVideo' | 'pauseVideo',
) => {
  if (!iFrame || !iFrame.contentWindow) return;

  iFrame.contentWindow.postMessage(
    JSON.stringify({ event: 'command', func: func }),
    '*',
  );
};

export const toggleIFrameMute = (iFrame: HTMLIFrameElement, mute: boolean) => {
  if (!iFrame || !iFrame.contentWindow) return;

  iFrame.contentWindow.postMessage(
    JSON.stringify({
      event: 'command',
      func: 'setVolume',
      args: [mute ? 0 : 1],
    }),
    '*',
  );
};

/** when an episode airs, in the viewer's time: "mañana, 12:30", "el sábado 3 de enero, 12:30" */
export const airingDate = (airingAt: number) => {
  const date = new Date(airingAt * 1000);
  const days = Math.round(
    (new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000,
  );
  const day =
    days < 2
      ? new Intl.RelativeTimeFormat(getLocale(), { numeric: 'auto' }).format(days, 'day')
      : t('on {date}', {
          date: date
            .toLocaleDateString(getLocale(), {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })
            .replace(',', ''),
        });
  const time = date.toLocaleTimeString(getLocale(), { hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
};

/** the text of an AniList description, without its HTML */
export const plainText = (html: string) =>
  new DOMParser()
    .parseFromString(html.replace(/<br\s*\/?>/gi, '\n'), 'text/html')
    .body.textContent!.replace(/\n{3,}/g, '\n\n')
    .trim();
