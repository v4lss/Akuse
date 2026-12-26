import './styles/TopBar.css';

import {
  faArrowLeft,
  faGear,
  faMagnifyingGlass,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { t } from '../modules/i18n';

const CATALOG = '/catalog';

const TopBar: React.FC<{
  /** closes the anime that is open */
  onBack?: () => void;
}> = ({ onBack }) => {
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const query: string = state?.q ?? '';

  const search = (q: string) =>
    navigate(CATALOG, { state: { q }, replace: pathname === CATALOG });

  return (
    <header className="topbar">
      {onBack && (
        <button
          type="button"
          className="icon-button glass"
          aria-label={t('Back')}
          onClick={onBack}
        >
          <FontAwesomeIcon icon={faArrowLeft} aria-hidden="true" />
        </button>
      )}
      <form
        className="glass"
        role="search"
        onSubmit={(event) => event.preventDefault()}
      >
        <FontAwesomeIcon icon={faMagnifyingGlass} aria-hidden="true" />
        <input
          type="text"
          aria-label={t('Search anime')}
          placeholder={t('Search anime')}
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !query) return;
            event.preventDefault();
            search('');
          }}
        />
        {query && (
          <button
            type="button"
            className="icon-button"
            aria-label={t('Clear search')}
            onClick={() => search('')}
          >
            <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          </button>
        )}
      </form>
      <Link
        to="/settings"
        className="icon-button glass settings"
        aria-label={t('Settings')}
        aria-current={pathname === '/settings' ? 'page' : undefined}
      >
        <FontAwesomeIcon icon={faGear} aria-hidden="true" />
      </Link>
    </header>
  );
};

export default TopBar;
