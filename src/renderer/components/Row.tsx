import './styles/Row.css';

import { faChevronLeft, faChevronRight } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Children, useEffect, useRef, useState } from 'react';

import { t } from '../../modules/i18n';

/** cards side by side, with buttons to move by as many as fit */
const Row: React.FC<{ className?: string; children: React.ReactNode }> = ({
  className = '',
  children,
}) => {
  const rowRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);

  useEffect(() => {
    const row = rowRef.current!;
    const update = () => {
      setAtStart(row.scrollLeft <= 1);
      setAtEnd(row.scrollLeft + row.clientWidth >= row.scrollWidth - 1);
    };
    const resized = new ResizeObserver(update);
    resized.observe(row);
    row.addEventListener('scroll', update, { passive: true });
    return () => {
      resized.disconnect();
      row.removeEventListener('scroll', update);
    };
  }, [Children.count(children)]);

  const move = (direction: 1 | -1) => {
    const row = rowRef.current!;
    const { paddingLeft, columnGap } = getComputedStyle(row);
    const visible = row.clientWidth - 2 * parseFloat(paddingLeft) + parseFloat(columnGap);
    row.scrollBy({ left: direction * visible });
  };

  return (
    <div className="row-frame">
      <div className={`covers row ${className}`} ref={rowRef}>
        {children}
      </div>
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
    </div>
  );
};

export default Row;
