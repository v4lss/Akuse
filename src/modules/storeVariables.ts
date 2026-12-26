import Store from 'electron-store';

import type { Provider } from './sourceOverride';

const STORE = new Store();

const defaultValues = {
  update_progress: true,
  autoplay_next: true,
  dubbed: false,
  source_flag: 'LATINO',
  subtitle_language: 'English',
  intro_skip_time: 85,
  key_press_skip: 5,
  show_duration: true,
  volume: 1,
  history: { entries: {} },
  provider_match_cache: {},
  adult_content: true,
};

export const setDefaultStoreVariables = () => {
  for (const [key, value] of Object.entries(defaultValues)) {
    if (STORE.has(key)) continue;
    STORE.set(key, value);
  }

  // only two languages remain: Latin Spanish dub and Spanish subtitles
  // (the English and Italian sources were removed)
  const source = STORE.get('source_flag') as string;
  if (source === 'HENTAILA') STORE.set('source_flag', 'ANIMEAV1_SUB');
  else if (source !== 'ANIMEAV1_SUB') STORE.set('source_flag', 'LATINO');
  // replaced by the audio chosen per series ('series_audio')
  if (STORE.has('fallback_source')) STORE.delete('fallback_source');

  // "Latino" gained new sources (HenaoJara, Anime-JL): forget its remembered
  // matches once, so every anime is searched again in all of them
  const LATINO_SOURCES_VERSION = 4;
  const version = (STORE.get('latino_sources_version') as number) ?? 1;
  if (version < LATINO_SOURCES_VERSION) {
    const cache = (STORE.get('provider_match_cache') ?? {}) as Record<string, any>;
    for (const key of Object.keys(cache))
      if (/-LATINO(HENTAI)?-/.test(key)) delete cache[key];
    STORE.set('provider_match_cache', cache);
    STORE.set('latino_sources_version', LATINO_SOURCES_VERSION);
  }
};

export const getProviderSearchMatch = (
  anilistId: number,
  provider: Provider,
  dubbed: boolean,
): any | null => {
  const cache = STORE.get('provider_match_cache', {}) as any;
  const match = cache[`${anilistId}-${provider}-${dubbed}`];

  return match && !(match.until < Date.now()) ? match : null;
};

/**
 *
 * used for the provider matches caching
 *
 * first 3 params make the id
 * pattern: anilistId-provider-dubbed
 * @param anilistId
 * @param provider
 * @param dubbed
 *
 * result from the provider
 * @param choice
 * @returns
 */
export const setProviderSearchMatch = (
  anilistId: number,
  provider: Provider,
  dubbed: boolean,
  choice: any,
) => {
  const cache = STORE.get('provider_match_cache', {}) as any;
  const key = `${anilistId}-${provider}-${dubbed}`;
  const value = {
    id: choice.id,
    title: choice.title,
    image: choice.image,
    // some of the sites did not answer: they are asked again the next day
    until: choice.partial ? Date.now() + 24 * 60 * 60 * 1000 : undefined,
  };

  cache[key] = {
    ...cache[key],
    ...value,
  };

  STORE.set('provider_match_cache', cache);
};
