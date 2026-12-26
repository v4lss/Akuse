import Store from 'electron-store';
import { createContext } from 'react';

import { isAkuseAccount, setFavourites, viewerInfo } from '../modules/akuseAccount';

const STORE = new Store();

export const MAX_FAVOURITES = 5;

export interface Viewer {
  /** only with an account */
  name?: string;
  email?: string;
  avatar?: string;
  since?: string;
  favourites: number[];
}

/** the account, or what a guest chose on this device */
export const loadViewer = async (): Promise<Viewer> => {
  if (!isAkuseAccount())
    return { favourites: (STORE.get('favourites') as number[]) ?? [] };
  const { name, email, avatar, since, favourites } = await viewerInfo();
  return { name, email, avatar: avatar.large, since, favourites };
};

/** returns an error to show, or null */
export const saveFavourites = async (favourites: number[]) => {
  if (isAkuseAccount()) return setFavourites(favourites);
  STORE.set('favourites', favourites);
  return null;
};

export const ViewerContext = createContext<{
  viewer?: Viewer;
  /** the account could not be loaded */
  failed: boolean;
  /** the account changed: name, photo */
  reload: () => void;
  /** returns an error to show, or null */
  toggleFavourite: (id: number) => Promise<string | null>;
}>({ failed: false, reload: () => {}, toggleFavourite: async () => null });
