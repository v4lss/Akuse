import Store from 'electron-store';

/** What the viewer changed in Settings, Appearance: the styles read it from <html>. */

const STORE = new Store();

/** the app's own colour is the first one */
export const TINTS = ['#ff5560', '#ff8a3d', '#e8b33a', '#4fc37a', '#35b8c9', '#7f9bff', '#e27bd0'];

export const applyLook = () => {
  const root = document.documentElement;
  root.lang = STORE.get('language') === 'en' ? 'en' : 'es';
  const tint = STORE.get('tint') as string;
  root.style.setProperty('--tint', TINTS.includes(tint) ? tint : TINTS[0]);
  root.dataset.covers = (STORE.get('covers') as string) ?? 'medium';
  root.dataset.motion = STORE.get('less_motion') ? 'less' : 'full';
};
