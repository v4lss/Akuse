import { useEffect, useRef, useState } from 'react';

import { ListAnimeData } from '../../types/anilistAPITypes';

export interface Page {
  anime: ListAnimeData[];
  /** there are more pages after this one */
  more: boolean;
}

/**
 * Results that come in pages: the next one is asked for near the end of the
 * scroll. `query` says what is being asked: when it changes it starts again,
 * and the answers to the one before are ignored.
 */
const usePages = (query: string, loadPage: (page: number) => Promise<Page>) => {
  const [attempt, setAttempt] = useState(0);
  const [shown, setShown] = useState<{ query: string; anime: ListAnimeData[] }>();
  const [failed, setFailed] = useState(false);
  const progress = useRef({ query, next: 1, more: true, busy: false, found: 0 });

  const load = async () => {
    const current = progress.current;
    if (current.busy || !current.more) return;
    current.busy = true;
    try {
      const { anime, more } = await loadPage(current.next);
      if (current !== progress.current) return;
      const first = current.next === 1;
      const found = current.found + anime.length;
      Object.assign(current, { next: current.next + 1, more, found });
      setShown((last) => ({
        query,
        anime: first || !last ? anime : last.anime.concat(anime),
      }));
    } catch (error: any) {
      console.log(`${query}: ${error?.message ?? error}`);
      if (current === progress.current && !current.found) setFailed(true);
    } finally {
      current.busy = false;
    }
  };

  useEffect(() => {
    progress.current = { query, next: 1, more: true, busy: false, found: 0 };
    setFailed(false);
    load();
  }, [query, attempt]);

  const pageRef = useRef<HTMLElement>(null);
  const loadNearEnd = () => {
    const page = pageRef.current!;
    if (page.scrollHeight - page.scrollTop - page.clientHeight < 800) load();
  };
  // few results or a very big window: there is nothing to scroll yet
  useEffect(() => {
    if (shown) loadNearEnd();
  }, [shown]);

  return {
    /** undefined: nothing has arrived yet */
    anime: shown?.anime,
    /** there is nothing, and no page left to ask for */
    empty: !progress.current.found && !progress.current.more,
    /** what is shown belongs to another search */
    old: !!shown && shown.query !== query,
    failed,
    reload: () => setAttempt((count) => count + 1),
    /** for the element that scrolls */
    scroller: { ref: pageRef, onScroll: loadNearEnd },
  };
};

export default usePages;
