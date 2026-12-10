import Store from 'electron-store';

/**
 * Source used to play the anime that is open right now.
 * Normally it is the one chosen in Settings, but when that one is
 * "Latino" and the anime has no Latin Spanish version, the anime page
 * switches (only for that anime) to another language.
 */

const STORE = new Store();
let override: string | null = null;

export const DEFAULT_FALLBACK_SOURCE = 'ANIMEAV1_SUB';

export const getActiveSource = (): string =>
  override ?? (STORE.get('source_flag') as string);

export const getSourceOverride = () => override;

export const setSourceOverride = (source: string | null) => {
  override = source;
};

/** last language picked for animes without Latin Spanish */
export const getFallbackSource = (): string =>
  (STORE.get('fallback_source') as string) ?? DEFAULT_FALLBACK_SOURCE;

export const setFallbackSource = (source: string) => {
  STORE.set('fallback_source', source);
};
