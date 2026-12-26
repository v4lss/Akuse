import { useEffect, useReducer } from 'react';

import { listEntry, onListChange } from '../../modules/akuseAccount';
import { onHistoryChange } from '../../modules/history';
import { isLatino, onLatinoCatalogChange } from '../../modules/latinoCatalog';
import { inLibrary, watchedEpisodes } from '../../modules/watching';
import type { Media } from '../../types/anilistGraphQLTypes';

/** what the viewer did with an anime and whether it is dubbed, always up to date */
const useMarks = (media?: Media) => {
  const [, refresh] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    const stop = [onListChange, onHistoryChange, onLatinoCatalogChange].map((on) =>
      on(refresh),
    );
    return () => stop.forEach((off) => off());
  }, []);

  const id = media?.id;
  return {
    entry: id ? listEntry(id) : null,
    saved: !!id && inLibrary(id),
    watched: id ? watchedEpisodes(id) : 0,
    latino: isLatino(media),
  };
};

export default useMarks;
