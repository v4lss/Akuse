import Store from 'electron-store';
import { Provider } from '../renderer/tabs/Tab4';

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
  trailer_volume_on: false,
  volume: 1,
  episodes_per_page: 30,
  history: { entries: {} },
  provider_match_cache: {},
  adult_content: true,
  light_mode: false,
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

  // "Latino" gained new sources (HenaoJara): forget its remembered
  // matches once, so every anime is searched again in all of them.
  // Version 3: LatinoHentai changed all its addresses
  const LATINO_SOURCES_VERSION = 3;
  const version = (STORE.get('latino_sources_version') as number) ?? 1;
  if (version < LATINO_SOURCES_VERSION) {
    const cache = (STORE.get('provider_match_cache') ?? {}) as Record<string, any>;
    for (const key of Object.keys(cache))
      if (
        key.includes('-LATINOHENTAI-') ||
        (version < 2 && key.includes('-LATINO-'))
      )
        delete cache[key];
    STORE.set('provider_match_cache', cache);
    STORE.set('latino_sources_version', LATINO_SOURCES_VERSION);
  }
};

export const getSourceFlag = async (): Promise<Provider | null> => {
  const source = STORE.get('source_flag') as Provider;
  return ['LATINO', 'ANIMEAV1_SUB', 'HENTAILA', 'LATINOHENTAI'].includes(source)
    ? source
    : null;
};

export const getProviderSearchMatch = (
  anilistId: number,
  provider: Provider,
  dubbed: boolean,
): any | null => {
  const cache = STORE.get('provider_match_cache', {}) as any;
  const key = `${anilistId}-${provider}-${dubbed}`;

  console.log(key);
  console.log(cache[key]);

  return cache[key] ?? null;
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
  };

  cache[key] = {
    ...cache[key],
    ...value,
  };

  STORE.set('provider_match_cache', cache);
};
