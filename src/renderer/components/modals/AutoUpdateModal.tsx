import './styles/AutoUpdateModal.css';

import { ipcRenderer, IpcRendererEvent } from 'electron';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { t } from '../../../modules/i18n';
import { OS } from '../../../modules/os';
import { NotesSection, parseReleaseNotes } from '../../../modules/releaseNotes';
import Dialog from './Dialog';

const megabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);

const whatFollows = () => {
  if (OS.isWindows)
    return 'When the download ends, akuse closes to install it and opens again.';
  if (OS.isAndroid)
    return 'When the download ends, Android asks you to confirm. The first time, it also asks you to let akuse install apps.';
  return 'It is downloaded from the akuse page, which opens in your browser.';
};

/** opens by itself when there is a new version */
const AutoUpdateModal = () => {
  const [update, setUpdate] = useState<{ version: string; notes: NotesSection[] }>();
  /** undefined: not started */
  const [download, setDownload] = useState<{ percent: number; total: number }>();

  useEffect(() => {
    const show = (_event: IpcRendererEvent, info: any) =>
      setUpdate({
        version: info.version,
        notes: parseReleaseNotes(info.releaseNotes ?? ''),
      });
    const progress = (_event: IpcRendererEvent, info: any) => setDownload(info);
    ipcRenderer.on('update-available-info', show);
    ipcRenderer.on('downloading', progress);
    return () => {
      ipcRenderer.removeListener('update-available-info', show);
      ipcRenderer.removeListener('downloading', progress);
    };
  }, []);

  if (!update) return null;
  const { version, notes } = update;
  const close = () => setUpdate(undefined);

  const start = async () => {
    if (OS.isWindows || OS.isAndroid) setDownload({ percent: 0, total: 0 });
    try {
      await ipcRenderer.invoke('download-update');
      close();
    } catch (error) {
      console.log(`update not downloaded: ${error}`);
      toast.error(
        t('The update could not be downloaded. Check your connection and try again.'),
      );
    }
    setDownload(undefined);
  };

  return (
    <Dialog title={t('Version {version} is out', { version })} onClose={close}>
      <p>{t(whatFollows())}</p>

      {notes.length > 0 && (
        <div
          className="release-notes selectable"
          role="region"
          aria-label={t("What's new")}
          tabIndex={0}
        >
          {notes.map(({ title, items }) => (
            <section key={title + items[0]}>
              {title && <h3>{t(title)}</h3>}
              <ul>
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {download ? (
        <label className="download">
          <progress max={100} value={download.percent} />
          {download.total
            ? t('{done} of {total} MB', {
                done: megabytes((download.percent * download.total) / 100),
                total: megabytes(download.total),
              })
            : t('Downloading')}
        </label>
      ) : (
        <div className="actions">
          <button type="button" className="button primary" onClick={start}>
            {t('Download')}
          </button>
          <button type="button" className="button" onClick={close}>
            {t('Later')}
          </button>
        </div>
      )}
    </Dialog>
  );
};

export default AutoUpdateModal;
