import type { ListAnimeData } from '../types/anilistAPITypes';

export interface ViewerStats {
  anime: number;
  episodes: number;
  minutes: number;
  /** minutes of each genre, the most watched first */
  genres: { genre: string; minutes: number }[];
}

/** what the viewer has watched; `watched` says how many episodes of an anime */
export const viewerStats = (
  library: ListAnimeData[],
  watched: (mediaId: number) => number,
): ViewerStats => {
  const stats = { anime: 0, episodes: 0, minutes: 0 };
  const genres = new Map<string, number>();
  for (const { media } of library) {
    const episodes = watched(media.id!);
    if (!episodes) continue;
    const minutes = episodes * (media.duration ?? 0);
    stats.anime += 1;
    stats.episodes += episodes;
    stats.minutes += minutes;
    for (const genre of media.genres ?? [])
      genres.set(genre, (genres.get(genre) ?? 0) + minutes);
  }
  return {
    ...stats,
    genres: [...genres]
      .map(([genre, minutes]) => ({ genre, minutes }))
      .filter(({ minutes }) => minutes)
      .sort((a, b) => b.minutes - a.minutes),
  };
};
