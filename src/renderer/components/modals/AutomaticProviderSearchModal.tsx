import './styles/AutomaticProviderSearchModal.css';

import { FormEvent, useState } from 'react';
import Store from 'electron-store';

import { t } from '../../../modules/i18n';
import { searchInProvider } from '../../../modules/providers/api';
import { getActiveSource, Provider } from '../../../modules/sourceOverride';
import { setProviderSearchMatch } from '../../../modules/storeVariables';
import { getTitle } from '../../../modules/utils';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import Dialog from './Dialog';

const STORE = new Store();
const SOURCE_DOWN = 'The source is not responding. Try again in a few minutes.';

interface Result {
  id: string;
  title: string;
  image?: string;
}

/** the anime was not found in its source: the viewer looks for it by another title */
const AutomaticProviderSearchModal: React.FC<{
  listAnimeData: ListAnimeData;
  /** the sites did not answer: they may well have it */
  down: boolean;
  onClose: () => void;
  onPlay: (providerAnimeId: string) => void;
}> = ({ listAnimeData, down, onClose, onPlay }) => {
  const [provider] = useState(() => getActiveSource() as Provider);
  const dubbed = STORE.get('dubbed') as boolean;
  const animeId = listAnimeData.media.id!;

  const [title, setTitle] = useState(() => getTitle(listAnimeData.media));
  /** undefined: still looking */
  const [results, setResults] = useState<Result[] | undefined>([]);
  const [message, setMessage] = useState(() => {
    if (down) return SOURCE_DOWN;
    return listAnimeData.media.status === 'RELEASING'
      ? 'This anime is not in the sources yet. New releases can take a few days to be uploaded; you can also search for it by another title.'
      : 'No source has this anime, or it is there under another title: you can search for it here.';
  });

  const search = async (event: FormEvent) => {
    event.preventDefault();
    if (!results) return;
    setResults(undefined);
    setMessage('');
    const found = await searchInProvider(title.trim()).catch(() => null);
    setResults(found ?? []);
    if (!found?.length) setMessage(found ? 'No results found.' : SOURCE_DOWN);
  };

  const choose = (result: Result) => {
    setProviderSearchMatch(animeId, provider, dubbed, result);
    onPlay(result.id);
  };

  return (
    <Dialog title={t('Find it by its title')} onClose={onClose}>
      <form className="with-button" onSubmit={search}>
        <label className="field">
          <span>{t('Title in the source')}</span>
          <input
            type="text"
            className="input"
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={!results}>
          {t('Search')}
        </button>
      </form>

      {!results && <div className="spinner" role="status" aria-label={t('Searching')} />}
      {message && <p role="status">{t(message)}</p>}
      {!!results?.length && (
        <ul className="provider-results">
          {results.map((result) => (
            <li key={result.id}>
              <button type="button" onClick={() => choose(result)}>
                {result.image && (
                  <img src={result.image} alt="" width={48} height={68} loading="lazy" />
                )}
                <span>{result.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
};

export default AutomaticProviderSearchModal;
