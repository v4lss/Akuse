import { createContext } from 'react';
import { flushSync } from 'react-dom';

import type { ListAnimeData } from '../types/anilistAPITypes';

/** opens the page of an anime over the current one; with `play`, that episode starts too */
export type OpenAnime = (anime: ListAnimeData, play?: number) => void;

export const OpenAnimeContext = createContext<OpenAnime>(() => {});

const lessMotion = () =>
  document.documentElement.dataset.motion === 'less' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** the cover of the card that has the focus: it travels to the page and back */
const coverOf = (card: Element | null) =>
  card?.querySelector<HTMLElement>('.picture') ?? null;

/**
 * Changes what is on screen. `from` is the card that was pressed (opening) and
 * `to` the one that gets the focus back (closing).
 */
export const changePage = (
  update: () => void,
  { from = null, to = null }: { from?: Element | null; to?: HTMLElement | null } = {},
) => {
  const finish = () => {
    flushSync(update);
    to?.focus({ preventScroll: true });
  };
  if (!('startViewTransition' in document) || lessMotion()) {
    finish();
    return;
  }

  const leaving = coverOf(from);
  if (leaving) leaving.style.viewTransitionName = 'cover';
  const arriving = coverOf(to);
  const transition = (document as any).startViewTransition(() => {
    if (leaving) leaving.style.viewTransitionName = '';
    finish();
    if (arriving) arriving.style.viewTransitionName = 'cover';
  });
  // a minimized window skips the animation, not the change
  transition.ready.catch(() => {});
  transition.finished.finally(() => {
    if (arriving) arriving.style.viewTransitionName = '';
  });
};
