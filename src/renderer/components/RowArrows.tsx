import './styles/RowArrows.css';

import {
  faChevronLeft,
  faChevronRight,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { RefObject, useEffect, useState } from 'react';

import { t } from '../../modules/i18n';

interface RowArrowsProps {
  wrapperRef: RefObject<HTMLDivElement>;
  /** changes when the cards change, so the ends are measured again */
  itemCount: number;
}

// the row's side padding (room for the hover outline) and smallest gap
const EDGE = 50;
const MIN_GAP = 25;

const reduceMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Previous / next buttons drawn over a horizontal row of cards. */
const RowArrows: React.FC<RowArrowsProps> = ({ wrapperRef, itemCount }) => {
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return undefined;
    const update = () => {
      setAtStart(wrapper.scrollLeft <= 1);
      setAtEnd(wrapper.scrollLeft + wrapper.clientWidth >= wrapper.scrollWidth - 1);
    };
    // spread the gap so a whole number of cards fills the row edge to
    // edge: every stop, the last one too, then starts and ends on a card
    const fitEnd = () => {
      const list = wrapper.firstElementChild as HTMLElement | null;
      const card = list?.firstElementChild as HTMLElement | null;
      if (!list || !card) return;
      const visible = wrapper.clientWidth - 2 * EDGE;
      const count = Math.max(2, Math.floor((visible + MIN_GAP) / (card.offsetWidth + MIN_GAP)));
      list.style.columnGap = `${(visible - count * card.offsetWidth) / (count - 1)}px`;
      update();
    };
    fitEnd();
    wrapper.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', fitEnd);
    return () => {
      wrapper.removeEventListener('scroll', update);
      window.removeEventListener('resize', fitEnd);
    };
  }, [wrapperRef, itemCount]);

  // move by whole cards, so no card is left cut in half at the edge
  const move = (direction: 1 | -1) => {
    const wrapper = wrapperRef.current;
    const list = wrapper?.firstElementChild as HTMLElement | null;
    const card = list?.firstElementChild as HTMLElement | null;
    if (!wrapper || !list || !card) return;
    const gap = parseFloat(getComputedStyle(list).columnGap) || 0;
    const unit = card.offsetWidth + gap;
    const visible = Math.max(1, Math.floor((wrapper.clientWidth - 2 * EDGE + gap) / unit));
    const current = Math.round(wrapper.scrollLeft / unit);
    wrapper.scrollTo({ left: (current + direction * visible) * unit, behavior: reduceMotion() ? 'auto' : 'smooth' });
  };

  return (
    <>
      {!atStart && (
        <button
          type="button"
          className="row-arrow left"
          aria-label={t('Previous')}
          onClick={() => move(-1)}
        >
          <FontAwesomeIcon icon={faChevronLeft} aria-hidden="true" />
        </button>
      )}
      {!atEnd && (
        <button
          type="button"
          className="row-arrow right"
          aria-label={t('Next')}
          onClick={() => move(1)}
        >
          <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />
        </button>
      )}
    </>
  );
};

export default RowArrows;
