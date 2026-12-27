import './styles/MainNavbar.css';

import {
  faBookmark,
  faCalendarDays,
  faClapperboard,
  faGear,
  faHouse,
  faUser,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link, useLocation } from 'react-router-dom';

import { t } from '../modules/i18n';

const NavLink: React.FC<{
  to: string;
  text: string;
  children: React.ReactNode;
}> = ({ to, text, children }) => {
  const { pathname } = useLocation();
  return (
    <li>
      <Link to={to} aria-current={pathname === to ? 'page' : undefined}>
        <span className="mark">{children}</span>
        <span className="name">{text}</span>
      </Link>
    </li>
  );
};

const MainNavbar: React.FC<{ avatar?: string }> = ({ avatar }) => (
  <>
    {/* the app's icon */}
    <svg className="brand" viewBox="0 0 32 32" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M16 0a16 16 0 1 0 0 32h13.5a2.5 2.5 0 0 0 2.5-2.5V16A16 16 0 0 0 16 0Zm0 6.4a9.6 9.6 0 1 1 0 19.2 9.6 9.6 0 0 1 0-19.2Z"
      />
    </svg>
    <nav className="rail glass" aria-label={t('Main menu')}>
      <ul>
        <NavLink to="/" text={t('Home')}>
          <FontAwesomeIcon icon={faHouse} aria-hidden="true" />
        </NavLink>
        <NavLink to="/catalog" text={t('Catalog')}>
          {/* filled like the others; a grid looked the same as the calendar */}
          <FontAwesomeIcon icon={faClapperboard} aria-hidden="true" />
        </NavLink>
        <NavLink to="/library" text={t('My list')}>
          {/* the mark of the covers that are in it */}
          <FontAwesomeIcon icon={faBookmark} aria-hidden="true" />
        </NavLink>
        <NavLink to="/schedule" text={t('Schedule')}>
          <FontAwesomeIcon icon={faCalendarDays} aria-hidden="true" />
        </NavLink>
      </ul>
      <ul>
        <NavLink to="/settings" text={t('Settings')}>
          <FontAwesomeIcon icon={faGear} aria-hidden="true" />
        </NavLink>
        <NavLink to="/profile" text={t('Profile')}>
          {avatar ? (
            <img src={avatar} alt="" width={36} height={36} />
          ) : (
            <FontAwesomeIcon icon={faUser} aria-hidden="true" />
          )}
        </NavLink>
      </ul>
    </nav>
  </>
);

export default MainNavbar;
