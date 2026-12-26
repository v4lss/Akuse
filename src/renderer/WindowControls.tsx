import './styles/WindowControls.css';

import { faSquare } from '@fortawesome/free-regular-svg-icons';
import { faMinus, faXmark, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { ipcRenderer } from 'electron';
import { createPortal } from 'react-dom';

import { t } from '../modules/i18n';

const BUTTONS: [name: string, icon: IconDefinition, channel: string][] = [
  ['Minimize', faMinus, 'minimize-window'],
  ['Maximize or restore', faSquare, 'toggle-maximize-window'],
  ['Close akuse', faXmark, 'close-window'],
];

/** outside the app's root: they work with a dialog or the player open too */
const WindowControls = () =>
  createPortal(
    <div className="window-bar" data-tauri-drag-region>
      {BUTTONS.map(([name, icon, channel]) => (
        <button
          key={channel}
          type="button"
          aria-label={t(name)}
          // the focus stays where it was: Space still pauses the player
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => ipcRenderer.send(channel)}
        >
          <FontAwesomeIcon icon={icon} aria-hidden="true" />
        </button>
      ))}
    </div>,
    document.body,
  );

export default WindowControls;
