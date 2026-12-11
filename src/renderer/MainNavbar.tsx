import './styles/MainNavbar.css';

import {
  faBookmark,
  faCalendar,
  faCircleUser,
  faCompass,
  faFolder,
  IconDefinition,
} from '@fortawesome/free-regular-svg-icons';
import {
  faBookmark as faBookmarkFull,
  faCalendar as faCalendarFull,
  faCompass as faCompassFull,
  faFolderOpen as faFolderOpenFull,
  faGear,
  faMagnifyingGlass,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Store from 'electron-store';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import AccountModal from './components/modals/AccountModal';
import ProfileModal from './components/modals/ProfileModal';
import { t } from '../modules/i18n';

const SEARCH_PATH = '/tab3';

const NavLink: React.FC<{
  text: string;
  icon: IconDefinition;
  iconActive: IconDefinition;
  to: string;
  active: boolean;
}> = ({ text, icon, iconActive, to, active }) => (
  <li>
    <Link
      to={to}
      className={active ? 'nav-link active' : 'nav-link'}
      aria-current={active ? 'page' : undefined}
    >
      <FontAwesomeIcon icon={active ? iconActive : icon} aria-hidden="true" />
      <span>{text}</span>
    </Link>
  </li>
);

const store = new Store();

const MainNavbar: React.FC<{
  avatar?: string;
  name?: string;
  onProfileChange: () => void;
}> = ({ avatar, name, onProfileChange }) => {
  const logged = store.get('logged') as boolean;
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [query, setQuery] = useState('');
  const [showUserModal, setShowUserModal] = useState<boolean>(false);
  const [showAccountModal, setShowAccountModal] = useState<boolean>(false);

  // leaving the search page empties the search field
  useEffect(() => {
    if (pathname !== SEARCH_PATH) setQuery('');
  }, [pathname]);

  const search = (value: string) => {
    setQuery(value);
    navigate(SEARCH_PATH, {
      state: { q: value },
      replace: pathname === SEARCH_PATH,
    });
  };

  return (
    <nav className="main" aria-label={t('Main menu')}>
      <ul className="nav-links">
        <NavLink
          text={t('Discover')}
          icon={faCompass}
          iconActive={faCompassFull}
          to="/"
          active={pathname === '/'}
        />
        <NavLink
          text={t('Categories')}
          icon={faFolder}
          iconActive={faFolderOpenFull}
          to="/tab6"
          active={pathname === '/tab6'}
        />
        {logged && (
          <NavLink
            text={t('Library')}
            icon={faBookmark}
            iconActive={faBookmarkFull}
            to="/tab2"
            active={pathname === '/tab2'}
          />
        )}
        <NavLink
          text={t('Schedule')}
          icon={faCalendar}
          iconActive={faCalendarFull}
          to="/tab5"
          active={pathname === '/tab5'}
        />
      </ul>

      <div className="nav-actions">
        <form
          className="nav-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            search(query);
          }}
        >
          <FontAwesomeIcon
            className="search-icon"
            icon={faMagnifyingGlass}
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label={t('Search anime')}
            placeholder={t('Search anime')}
            value={query}
            onClick={() => pathname !== SEARCH_PATH && search(query)}
            onChange={(event) => search(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) search('');
            }}
          />
          {query && (
            <button
              type="button"
              className="clear"
              aria-label={t('Clear search')}
              onClick={() => search('')}
            >
              <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
            </button>
          )}
        </form>

        <Link
          to="/tab4"
          className={pathname === '/tab4' ? 'icon-button active' : 'icon-button'}
          aria-label={t('Settings')}
          aria-current={pathname === '/tab4' ? 'page' : undefined}
        >
          <FontAwesomeIcon icon={faGear} aria-hidden="true" />
        </Link>

        {logged ? (
          <>
            <ProfileModal
              show={showUserModal}
              onClose={() => setShowUserModal(false)}
              onChange={onProfileChange}
            />
            <button
              type="button"
              className="avatar-button"
              aria-label={t('Profile')}
              onClick={() => setShowUserModal(true)}
            >
              {avatar ? (
                <img src={avatar} alt="" width={34} height={34} />
              ) : (
                <span className="avatar-initial" aria-hidden="true">
                  {name?.charAt(0) || '?'}
                </span>
              )}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="login-button"
              onClick={() => setShowAccountModal(true)}
            >
              <FontAwesomeIcon icon={faCircleUser} aria-hidden="true" />
              <span>{t('Log-In')}</span>
            </button>
            <AccountModal
              show={showAccountModal}
              onClose={() => setShowAccountModal(false)}
            />
          </>
        )}
      </div>
    </nav>
  );
};

export default MainNavbar;
