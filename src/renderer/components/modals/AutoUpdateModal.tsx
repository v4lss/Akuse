import './styles/AutoUpdateModal.css';

import ReactDOM from 'react-dom';
import { ModalPage, ModalPageShadow, ModalPageSizeableContent } from './Modal';
import { useEffect, useRef, useState } from 'react';
import { ButtonMain } from '../Buttons';
import {
  faCloudDownload,
} from '@fortawesome/free-solid-svg-icons';
import { ipcRenderer, IpcRendererEvent } from 'electron';
import { t } from '../../../modules/i18n';
import { NotesSection, parseReleaseNotes } from '../../../modules/releaseNotes';

const modalsRoot = document.getElementById('modals-root');

const AutoUpdateModal: React.FC<{ show: boolean; onClose: () => void }> = ({
  show,
  onClose,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);

  const [version, setVersion] = useState<string>('');
  const [notes, setNotes] = useState<NotesSection[]>([]);
  const [progressMB, setProgressMB] = useState<string>('');
  const [totalMB, setTotalMB] = useState<string>('');
  const [downloadedBarWidth, setDownloadedBarWidth] = useState<string>('0%');

  useEffect(() => {
    const showVersion = (_event: IpcRendererEvent, info: any) => {
      setVersion(info.version);
      setNotes(parseReleaseNotes(info.releaseNotes ?? ''));
    };
    const showProgress = (_event: IpcRendererEvent, info: any) => {
      setProgressMB(((info.percent * info.total) / 100 / 1024 / 1024).toFixed(2));
      setTotalMB((info.total / 1024 / 1024).toFixed(2));
      setDownloadedBarWidth(`${info.percent}%`);
    };
    ipcRenderer.on('update-available-info', showVersion);
    ipcRenderer.on('downloading', showProgress);
    return () => {
      ipcRenderer.removeListener('update-available-info', showVersion);
      ipcRenderer.removeListener('downloading', showProgress);
    };
  }, []);

  return ReactDOM.createPortal(
    <>
      <ModalPageShadow show={show} />
      <ModalPage show={show} modalRef={modalRef} closeModal={onClose}>
        <ModalPageSizeableContent
          width={460}
          closeModal={onClose}
          title={t("New update available")}
        >
          <div className="auto-update-modal-content">
            <div className="heading">
              <span className="version">v{version}</span>
              {/* <span className="date">2024-6-20</span> */}
            </div>

            <p>
              {t(
                'A new version of Akuse is available. Update and wait for it to finish to download the latest changes.',
              )}
            </p>

            {notes.length > 0 && (
              <div
                className="release-notes"
                role="region"
                aria-label={t("What's new")}
                tabIndex={0}
              >
                {notes.map(({ title, items }, index) => (
                  <section key={index}>
                    {title && <h2>{t(title)}</h2>}
                    <ul>
                      {items.map((item, number) => (
                        <li key={number}>{item}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}

            {totalMB && (
              <div className="mb">
                <span>
                  {progressMB} / {totalMB} MB
                </span>
              </div>
            )}
            <div className="progress-bar">
              <div
                className="downloaded"
                style={{ width: downloadedBarWidth }}
              />
            </div>

            <div className="download-wrapper">
              <ButtonMain
                text={t('Download')}
                tint="primary"
                icon={faCloudDownload}
                onClick={() => {
                  ipcRenderer.send('download-update');
                }}
              />
            </div>
          </div>
        </ModalPageSizeableContent>
      </ModalPage>
    </>,
    modalsRoot!,
  );
};

export default AutoUpdateModal;
