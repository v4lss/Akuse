import '../styles/style.css';
import '../styles/components.css';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Toaster } from 'react-hot-toast';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';

import { loadLatinoCatalog } from '../modules/latinoCatalog';
import { OS } from '../modules/os';
import { setDefaultStoreVariables } from '../modules/storeVariables';
import { ListAnimeData } from '../types/anilistAPITypes';
import { applyLook } from './look';
import AnimePage from './components/AnimePage';
import ErrorBoundary from './components/ErrorBoundary';
import AutoUpdateModal from './components/modals/AutoUpdateModal';
import useLayer from './hooks/useLayer';
import useLoad from './hooks/useLoad';
import MainNavbar from './MainNavbar';
import { changePage, OpenAnime, OpenAnimeContext } from './openAnime';
import Scene, { SceneProvider } from './Scene';
import Catalog from './tabs/Catalog';
import Home from './tabs/Home';
import Library from './tabs/Library';
import Profile from './tabs/Profile';
import Schedule from './tabs/Schedule';
import Settings from './tabs/Settings';
import TopBar from './TopBar';
import {
  loadViewer,
  MAX_FAVOURITES,
  saveFavourites,
  ViewerContext,
} from './viewer';
import WindowControls from './WindowControls';

setDefaultStoreVariables();
applyLook();

interface Opened {
  key: number;
  anime: ListAnimeData;
  play?: number;
  /** what was pressed to open it: it gets the focus back */
  from: HTMLElement | null;
}

/** the page of the menu, and over it the anime opened from there, one over another */
const Stage = () => {
  const { pathname, key } = useLocation();
  const navigate = useNavigate();
  const [opened, setOpened] = useState<Opened[]>([]);
  const top = opened[opened.length - 1];
  // the pictures each page puts behind it, by path or by opened anime
  const [scenes, setScenes] = useState<Record<string, string>>({});
  const sceneOf = (place: string | number) => (pictures: string) =>
    setScenes((known) => ({ ...known, [place]: pictures }));

  const openAnime: OpenAnime = useCallback((anime, play) => {
    const from = document.activeElement as HTMLElement | null;
    const open = () =>
      setOpened((list) => [...list, { key: Date.now(), anime, play, from }]);
    // the player covers everything: nothing to see changing
    if (play) open();
    else changePage(open, { from });
  }, []);

  const close = () =>
    changePage(() => setOpened((list) => list.slice(0, -1)), { to: top?.from });
  // Android's Back button goes through Home before leaving
  useLayer(OS.isAndroid && pathname !== '/', () => navigate('/'));
  useLayer(!!top, close);

  // going to another page of the menu leaves the anime behind
  useEffect(() => setOpened((list) => (list.length ? [] : list)), [key]);

  return (
    <OpenAnimeContext.Provider value={openAnime}>
      <div className="stage">
        <Scene pictures={scenes[top?.key ?? pathname]} />
        <TopBar onBack={top && close} />
        <div className="page" inert={top ? '' : undefined}>
          <SceneProvider value={sceneOf(pathname)}>
            <ErrorBoundary key={pathname}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/catalog" element={<Catalog />} />
                <Route path="/library" element={<Library />} />
                <Route path="/schedule" element={<Schedule />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/profile" element={<Profile />} />
              </Routes>
            </ErrorBoundary>
          </SceneProvider>
        </div>
        {opened.map((entry) => (
          <SceneProvider key={entry.key} value={sceneOf(entry.key)}>
            <ErrorBoundary>
              <AnimePage
                listAnimeData={entry.anime}
                play={entry.play}
                active={entry === top}
              />
            </ErrorBoundary>
          </SceneProvider>
        ))}
      </div>
    </OpenAnimeContext.Provider>
  );
};

export default function App() {
  const { data: viewer, failed, reload } = useLoad('viewer', loadViewer);

  // which anime are in Latin Spanish, for the tag on the cards
  useEffect(() => {
    loadLatinoCatalog();
  }, []);

  const toggleFavourite = async (id: number) => {
    // without the ones it already has, saving this one would delete them
    const current = viewer ?? (await loadViewer().catch(() => null));
    if (!current) return 'Your account could not be loaded.';
    const { favourites } = current;
    const without = favourites.filter((favourite) => favourite !== id);
    if (
      without.length === favourites.length &&
      favourites.length >= MAX_FAVOURITES
    )
      return 'You already have {n} favourites. Remove one to add this.';
    const error = await saveFavourites(
      without.length === favourites.length ? [...favourites, id] : without,
    );
    reload();
    return error;
  };

  return (
    <ViewerContext.Provider value={{ viewer, failed, reload, toggleFavourite }}>
      <MemoryRouter>
        <div className="app">
          <MainNavbar avatar={viewer?.avatar} />
          <Stage />
        </div>
      </MemoryRouter>
      {(OS.isWindows || OS.isLinux) && <WindowControls />}
      <AutoUpdateModal />
      {createPortal(
        <Toaster
          position="bottom-center"
          // over the menu, which on a phone is at the bottom
          containerStyle={{ zIndex: 1100, bottom: 'calc(var(--bar) + 16px)' }}
          toastOptions={{
            className: 'toast',
            duration: 5000,
            error: { iconTheme: { primary: '#ff8f7a', secondary: '#0b0b0d' } },
          }}
        />,
        document.body,
      )}
    </ViewerContext.Provider>
  );
}
