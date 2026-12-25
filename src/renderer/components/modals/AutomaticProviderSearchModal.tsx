import './styles/AutomaticProviderSearchModal.css';

import { faSearch } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Store from 'electron-store';
import { useEffect, useRef, useState } from 'react';
import { Dots } from 'react-activity';
import ReactDOM from 'react-dom';

import {
  searchAutomaticMatchInProvider,
  searchInProvider as searchInProviderApi,
} from '../../../modules/providers/api';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import { getActiveSource } from '../../../modules/sourceOverride';
import { Provider } from '../../tabs/Tab4';
import { ModalPage, ModalPageShadow, ModalPageSizeableContent } from './Modal';
import {
  getProviderSearchMatch,
  setProviderSearchMatch,
} from '../../../modules/storeVariables';
import { t } from '../../../modules/i18n';
import { getTitle } from '../../../modules/utils';

const modalsRoot = document.getElementById('modals-root');
const STORE = new Store();
const SOURCE_DOWN = 'The source is not responding. Try again in a few minutes.';

const AutomaticProviderSearchModal: React.FC<{
  show: boolean;
  listAnimeData?: ListAnimeData;
  episode?: number;
  onClose: () => void;
  onPlay: (providerAnimeId: string) => void;
}> = ({ show, listAnimeData, episode, onClose, onPlay }) => {
  const provider = getActiveSource() as Provider;
  const dubbed = STORE.get('dubbed') as boolean;

  const modalRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState<boolean>(false);
  const [results, setResults] = useState<any[]>([]);
  const [selectedTitle, setSelectedTitle] = useState('');
  const [feedbackText, setFeedbackText] = useState('');

  const handlePlayClick = (providerResult: any) => {
    rememberChoice(providerResult);
    onPlay(providerResult.id);
    closeModal();
  };

  /**
   * when the user chooses a result,
   * cache and remember the choice
   *
   * @param providerResult
   */
  const rememberChoice = (providerResult: any) => {
    setProviderSearchMatch(
      listAnimeData!.media.id!,
      provider,
      dubbed,
      providerResult,
    );
  };

  const closeModal = () => {
    onClose();
    setTimeout(() => {
      setResults([]);
      setSelectedTitle('');
    }, 400);
  };

  const handleInputKeydown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.keyCode === 229) return;
    if (event.code === 'Enter' && !loading) searchInProvider();
  };

  const startAutomaticMatch = async (staticProvider?: any) => {
    const cachedResult = getProviderSearchMatch(
      listAnimeData!.media.id!,
      staticProvider ?? provider,
      dubbed,
    );
    if (cachedResult !== null) {
      setResults([cachedResult]);
      return;
    }

    setResults([]);
    setFeedbackText('');
    setLoading(true);

    let providerResult: any = null;
    let failed = false;
    try {
      providerResult = await searchAutomaticMatchInProvider(
        listAnimeData!,
        episode!,
      );
    } catch (error) {
      console.log(error);
      failed = true;
    }
    providerResult && setResults([providerResult]);

    setLoading(false);
    if (!providerResult) {
      // usually a new episode the sites haven't uploaded yet: say so, and
      // leave the title ready for a manual search
      setFeedbackText(
        failed
          ? t(SOURCE_DOWN)
          : t('This anime is not in the sources yet. New releases can take a few days to be uploaded; you can also search for it by another title.'),
      );
      setSelectedTitle(getTitle(listAnimeData!.media));
    }
  };

  const searchInProvider = async () => {
    setResults([]);
    setFeedbackText('');
    setLoading(true);

    const providerResults = await searchInProviderApi(selectedTitle);
    providerResults && setResults(providerResults);

    setLoading(false);
    if (!providerResults || providerResults.length === 0)
      setFeedbackText(t(providerResults ? 'No results found.' : SOURCE_DOWN));
  };

  // modal is opened
  useEffect(() => {
    if (show) {
      startAutomaticMatch();
    }
  }, [show]);

  return ReactDOM.createPortal(
    <>
      <ModalPageShadow show={show} zIndex={21} />
      <ModalPage
        show={show}
        modalRef={modalRef}
        closeModal={closeModal}
        zIndex={22}
      >
        <ModalPageSizeableContent
          width={400}
          closeModal={closeModal}
          title={t("Select source")}
        >
          <div
            className="automatic-provider-search-content"
            onKeyDown={handleInputKeydown}
          >
            <span style={{ marginBottom: 5 }}>
              {t("Auto-matches AniList titles to provider titles.")}
              <br />
              {t("If incorrect or missing, use the search bar.")}
            </span>

            <div className="search-container">
              <input
                type="text"
                id="search-page-filter-title"
                placeholder={t("Search manually by title...")}
                value={selectedTitle}
                onChange={(event: any) => setSelectedTitle(event.target.value)}
              />

              <button onClick={searchInProvider}>
                <FontAwesomeIcon className="i" icon={faSearch} />
              </button>
            </div>

            {results.length === 0 && !loading && (
              <span style={{ marginTop: 20 }}>{feedbackText}</span>
            )}


            {loading ? (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  width: '100%',
                }}
              >
                <Dots />
              </div>
            ) : (
              results.length !== 0 && (
                <div className="cards-group">
                  {results.length !== 0 &&
                    results?.map((result, index) => (
                      <div
                        key={index}
                        className="card"
                        onClick={() => {
                          handlePlayClick(result);
                        }}
                      >
                        {result?.image && (
                          <img src={result?.image} alt="anime image" />
                        )}
                        <div className="right">
                          <p>
                            <strong>{t('Title: ')}</strong>
                            {result?.title}
                          </p>
                          <p>
                            <strong>{t('Id: ')}</strong>
                            {result?.id}
                          </p>
                        </div>
                      </div>
                    ))}
                </div>
              )
            )}
          </div>
        </ModalPageSizeableContent>
      </ModalPage>
    </>,
    modalsRoot!,
  );
};

export default AutomaticProviderSearchModal;
