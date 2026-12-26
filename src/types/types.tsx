export type EpisodeInfo = {
  image?: string;
  title?: {
    en?: string;
    es?: string;
  }
  summary?: string
  airdate?: string
  length?: string | number
  episodeNumber?: number
  /** season (TheTVDB numbering) */
  seasonNumber?: number
  episode?: string
};

export type ClientData = {
  clientId: number;
  redirectUri: string;
  /** not needed: login uses AniList's implicit grant (no secret) */
  clientSecret?: string;
};
