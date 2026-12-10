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
  faMagnifyingGlassPlus,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { ipcRenderer } from 'electron';
import Store from 'electron-store';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import isAppImage from '../modules/packaging/isAppImage';
import AuthCodeModal from './components/modals/AuthCodeModal';
import UserModal from './components/modals/UserModal';
import { t } from '../modules/i18n';

const Li: React.FC<{
  text: string;
  icon: IconDefinition;
  to: string;
  active: boolean;
  onClick: () => void;
}> = ({ text, icon, to, active, onClick }) => {
  return (
    <Link
      to={to}
      className={active ? 'active' : ''}
      onClick={onClick}
      aria-label={text}
      aria-current={active ? 'page' : undefined}
    >
      <li className={active ? 'active' : ''} data-title={text}>
        <div className="i-wrapper">
          <FontAwesomeIcon className="i" icon={icon} />
        </div>
        <span>{text}</span>
      </li>
    </Link>
  );
};

const LiLink: React.FC<{
  text: string;
  icon: IconDefinition;
  onClick: () => void;
}> = ({ text, icon, onClick }) => {
  return (
    <li data-title={text} onClick={onClick}>
      <div className="i-wrapper">
        <FontAwesomeIcon className="i" icon={icon} />
      </div>
      <span>{text}</span>
    </li>
  );
};

const store = new Store();

const MainNavbar: React.FC<{ avatar?: string }> = ({ avatar }) => {
  const logged = store.get('logged') as boolean;

  const [activeTab, setActiveTab] = useState(1);
  const [showUserModal, setShowUserModal] = useState<boolean>(false);
  const [showAuthCodeModal, setShowAuthCodeModal] = useState<boolean>(false);
  const [isPackaged, setIsPackaged] = useState<boolean>(false);

  useEffect(() => {
    ipcRenderer.invoke('get-is-packaged').then((packaged) => {
      setIsPackaged(packaged);
    });
  }, []);

  return (
    <nav className="main">
      <ul>
        <Li
          text={t("Discover")}
          icon={activeTab === 1 ? faCompassFull : faCompass}
          to="/"
          active={activeTab === 1}
          onClick={() => setActiveTab(1)}
        />
        <Li
          text={t('Categories')}
          icon={activeTab === 6 ? faFolderOpenFull : faFolder}
          to="/tab6"
          active={activeTab === 6}
          onClick={() => setActiveTab(6)}
        />
        {logged && (
          <Li
            text={t("Library")}
            icon={activeTab === 2 ? faBookmarkFull : faBookmark}
            to="/tab2"
            active={activeTab === 2}
            onClick={() => setActiveTab(2)}
          />
        )}
        <Li
          text={t("Schedule")}
          icon={activeTab === 5 ? faCalendarFull : faCalendar}
          to="/tab5"
          active={activeTab === 5}
          onClick={() => setActiveTab(5)}
        />
        <Li
          text={t("Search")}
          icon={activeTab === 3 ? faMagnifyingGlassPlus : faMagnifyingGlass}
          to="/tab3"
          active={activeTab === 3}
          onClick={() => setActiveTab(3)}
        />
        <Li
          text={t("Settings")}
          icon={faGear}
          to="/tab4"
          active={activeTab === 4}
          onClick={() => setActiveTab(4)}
        />
        {logged ? (
          <>
            <UserModal
              show={showUserModal}
              onClose={() => setShowUserModal(false)}
            />
            <button
              type="button"
              className="img-wrapper"
              aria-label={t('Profile')}
              onClick={() => {
                setShowUserModal(true);
              }}
            >
              <img src={avatar} alt="" />
            </button>
          </>
        ) : (
          <LiLink
            text={t("Log-In")}
            icon={faCircleUser}
            onClick={() => {
              setShowAuthCodeModal(true);
              ipcRenderer.send('open-login-url');
            }}
          />
        )}
        {!logged && (
          <>
            <AuthCodeModal
              show={showAuthCodeModal}
              onClose={() => setShowAuthCodeModal(false)}
            />
            {/* <LiLink
              text={t("Insert auth code")}
              icon={faLaptopCode}
              onClick={() => setShowAuthCodeModal(true)}
            /> */}
          </>
        )}
      </ul>
    </nav>
  );
};

export default MainNavbar;
