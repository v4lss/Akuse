import { t } from '../modules/i18n';

export const GENRES = [
  { value: '', label: t('Any') },
  { value: 'Action', label: t('Action') },
  { value: 'Adventure', label: t('Adventure') },
  { value: 'Comedy', label: t('Comedy') },
  { value: 'Drama', label: t('Drama') },
  { value: 'Ecchi', label: t('Ecchi') }, // Note: Consider filtering based on user preferences due to mature content
  { value: 'Fantasy', label: t('Fantasy') },
  { value: 'Horror', label: t('Horror') },
  { value: 'Mahou Shoujo', label: t('Mahou Shoujo') }, // Magical Girl
  { value: 'Mecha', label: t('Mecha') }, // Giant robots
  { value: 'Music', label: t('Music') },
  { value: 'Mystery', label: t('Mystery') }, // Misspelled in previous response
  { value: 'Psychological', label: t('Psychological') },
  { value: 'Romance', label: t('Romance') },
  { value: 'Sci-Fi', label: t('Sci-Fi') },
  { value: 'Slice of Life', label: t('Slice of Life') },
  { value: 'Sports', label: t('Sports') },
  { value: 'Supernatural', label: t('Supernatural') },
  { value: 'Thriller', label: t('Thriller') },
];

/** a few of AniList's 400 tags: what people look for besides the genre */
export const TAGS = [
  'Animals',
  'Band',
  'Basketball',
  "Boys' Love",
  'Coming of Age',
  'Crime',
  'Cyberpunk',
  'Death Game',
  'Demons',
  'Detective',
  'Dragons',
  'Female Harem',
  'Food',
  'Football',
  'Historical',
  'Idol',
  'Isekai',
  'Iyashikei',
  'Josei',
  'Love Triangle',
  'Magic',
  'Martial Arts',
  'Military',
  'Ninja',
  'Parody',
  'Pirates',
  'Post-Apocalyptic',
  'Reincarnation',
  'Revenge',
  'Samurai',
  'School',
  'Seinen',
  'Shoujo',
  'Shounen',
  'Space',
  'Super Power',
  'Survival',
  'Time Manipulation',
  'Tragedy',
  'Vampire',
  'Video Games',
  'Villainess',
  'War',
  'Work',
  'Youkai',
  'Yuri',
  'Zombie',
]
  .map((value) => ({ value, label: t(value) }))
  .sort((a, b) => a.label.localeCompare(b.label));

export const SEASONS = [
  { value: '', label: t('Any') },
  { value: 'WINTER', label: t('Winter') },
  { value: 'SPRING', label: t('Spring') },
  { value: 'SUMMER', label: t('Summer') },
  { value: 'FALL', label: t('Fall') },
];

export const FORMATS = [
  { value: '', label: t('Any') },
  { value: 'TV', label: t('TV Show') },
  { value: 'TV_SHORT', label: t('TV Short') },
  { value: 'MOVIE', label: t('Movie') },
  { value: 'SPECIAL', label: t('Special') },
  { value: 'OVA', label: t('OVA') },
  { value: 'ONA', label: t('ONA') },
  { value: 'MUSIC', label: t('Music') },
];

export const SORTS = [
  { value: '', label: t('Any') },
  { value: 'START_DATE_DESC', label: t('Release Date') },
  { value: 'SCORE_DESC', label: t('Score') },
  { value: 'POPULARITY_DESC', label: t('Popularity') },
  { value: 'TRENDING_DESC', label: t('Trending') },
];
