import './styles/Dialog.css';

import { faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

import { t } from '../../../modules/i18n';
import useLayer from '../../hooks/useLayer';

/** a window over the page: closes with Escape, its button or a click outside */
const Dialog: React.FC<{
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ title, onClose, wide = false, children }) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useLayer(true, onClose, true);

  useEffect(() => dialogRef.current!.focus(), []);

  return createPortal(
    <div
      className="dialog-ground"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        className={`dialog ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={dialogRef}
      >
        <header>
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t('Close')}
            onClick={onClose}
          >
            <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.getElementById('modals-root')!,
  );
};

export default Dialog;
