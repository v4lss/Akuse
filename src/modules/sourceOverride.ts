import Store from 'electron-store';

/**
 * Source used to play the anime that is open right now.
 * Normally it is the one chosen in Settings; the anime page sets the
 * source of the audio chosen for that series (dub or subtitles).
 */

export type Provider = 'LATINO' | 'ANIMEAV1_SUB' | 'LATINOHENTAI' | 'HENTAILA';

const STORE = new Store();
let override: string | null = null;

export const getActiveSource = (): string =>
  override ?? (STORE.get('source_flag') as string);

export const getSourceOverride = () => override;

export const setSourceOverride = (source: string | null) => {
  override = source;
};

export type Audio = 'LATINO' | 'SUB';

/** source of each audio (adult anime have their own two sources) */
export const sourceFor = (audio: Audio, adult: boolean = false): string =>
  audio === 'LATINO'
    ? adult ? 'LATINOHENTAI' : 'LATINO'
    : adult ? 'HENTAILA' : 'ANIMEAV1_SUB';

/** audio the user picked for a series, if any */
export const getSavedAudio = (anilistId: number): Audio | undefined =>
  ((STORE.get('series_audio') ?? {}) as Record<string, Audio>)[anilistId];

export const saveAudio = (anilistId: number, audio: Audio) => {
  const saved = (STORE.get('series_audio') ?? {}) as Record<string, Audio>;
  STORE.set('series_audio', { ...saved, [anilistId]: audio });
};
