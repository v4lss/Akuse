import './styles/Settings.css';

import { getVersion } from '@tauri-apps/api/app';
import { ipcRenderer } from 'electron';
import Store from 'electron-store';
import { ChangeEvent, PropsWithChildren, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { isAkuseAccount } from '../../modules/akuseAccount';
import { createBackup, restoreBackup } from '../../modules/backup';
import { setHistory } from '../../modules/history';
import { getLanguage, getLocale, LANGUAGES, setLanguage, t } from '../../modules/i18n';
import { onSourceChanged } from '../../modules/latinoCatalog';
import { OS } from '../../modules/os';
import { isLastSite, SITES } from '../../modules/providers/api';
import Choice from '../components/Choice';
import Dialog from '../components/modals/Dialog';
import Select from '../components/Select';
import { applyLook, TINTS } from '../look';

const STORE = new Store();
/** names of TINTS, in the same order */
const TINT_NAMES = ['Coral', 'Orange', 'Yellow', 'Green', 'Light blue', 'Blue', 'Pink'];

const useSetting = <T,>(key: string, initial: T) => {
  const [value, setValue] = useState((STORE.get(key) as T | undefined) ?? initial);
  const change = (next: T) => {
    STORE.set(key, next);
    setValue(next);
  };
  return [value, change] as const;
};

interface SettingText {
  title: string;
  hint?: string;
}

/** `group`: the control has a name of its own, or is made of several */
const Setting: React.FC<PropsWithChildren<SettingText & { group?: boolean }>> = ({
  title,
  hint,
  group,
  children,
}) => {
  const Line = group ? 'div' : 'label';
  return (
    <Line className="setting">
      <span>
        {title}
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </Line>
  );
};

const Switch: React.FC<
  SettingText & { name: string; initial?: boolean; onChange?: () => void }
> = ({ name, initial = false, onChange, ...text }) => {
  const [on, setOn] = useSetting(name, initial);
  return (
    <Setting {...text}>
      <input
        type="checkbox"
        className="switch"
        checked={on}
        onChange={(event) => {
          setOn(event.target.checked);
          onChange?.();
        }}
      />
    </Setting>
  );
};

/** the usual options, and the saved one if it is another */
const Seconds: React.FC<
  SettingText & { name: string; initial: number; options: number[] }
> = ({ name, initial, options, ...text }) => {
  const [value, setValue] = useSetting(name, initial);
  return (
    <Setting {...text}>
      <Select
        options={[...new Set([...options, value])]
          .sort((a, b) => a - b)
          .map((n) => ({ label: `${n} s`, value: n }))}
        selectedValue={value}
        onChange={setValue}
      />
    </Setting>
  );
};

/** in the titles of every site: what comes back tells whether they work */
const COMMON_WORD = 'kimi';

/** the sites the videos come from, to turn off the ones that fail */
const Sources: React.FC<{ adult: boolean }> = ({ adult }) => {
  const [off, setOff] = useSetting<string[]>('disabled_sites', []);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);
  const sites = SITES.filter((entry) => adult || !entry.adult);

  const check = async () => {
    setChecking(true);
    setAnswers({});
    await Promise.all(
      sites.map(async ({ site }) => {
        const start = performance.now();
        const found = await site.search(COMMON_WORD).catch(() => null);
        const seconds = ((performance.now() - start) / 1000).toLocaleString(getLocale(), {
          maximumFractionDigits: 1,
        });
        const answer = found?.length
          ? t('Works, it answered in {n} s', { n: seconds })
          : t(found ? 'It answers but finds nothing: it may have changed' : 'It does not answer');
        setAnswers((all) => ({ ...all, [site.key]: answer }));
      }),
    );
    setChecking(false);
  };

  return (
    <>
      {sites.map(({ site: { key, name }, audio }) => {
        const last = isLastSite(key);
        return (
          <label key={key} className="setting">
            <span>
              {name}
              <small>
                {t(audio)}
                {last && `. ${t('The only one left for this audio.')}`}
              </small>
            </span>
            <span className="answer" role="status">
              {answers[key] ?? (checking && t('Checking'))}
            </span>
            <input
              type="checkbox"
              className="switch"
              checked={!off.includes(key)}
              disabled={last}
              onChange={(event) =>
                setOff(event.target.checked ? off.filter((site) => site !== key) : [...off, key])
              }
            />
          </label>
        );
      })}
      <Setting
        group
        title={t('Check the sources')}
        hint={t('Searches in each one now, to see which of them is failing.')}
      >
        <button type="button" className="button" disabled={checking} onClick={check}>
          {t(checking ? 'Checking' : 'Check')}
        </button>
      </Setting>
    </>
  );
};

/** the history and settings in a file */
const Backup = () => {
  const save = () => {
    const name = `akuse ${new Date().toLocaleDateString('sv')}.json`;
    if (window.android) {
      window.android.save(name, createBackup());
      return;
    }
    const url = URL.createObjectURL(new Blob([createBackup()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast(t('Saving it in your Downloads folder.'));
  };

  const restore = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const text = await target.files?.[0]?.text().catch(() => '');
    target.value = '';
    if (text === undefined) return;
    const anime = restoreBackup(text);
    if (anime === null) {
      toast.error(t('That file is not an akuse backup.'));
      return;
    }
    toast.success(t('Backup restored. Anime in its history: {n}', { n: anime }));
    // the language, the colour and the audio are read when the app opens
    setTimeout(() => window.location.reload(), 2000);
  };

  return (
    <Setting
      group
      title={t('Backup')}
      hint={t(
        'What you watched on this device and these settings, in a file. Restoring adds to what there is.',
      )}
    >
      <span className="actions">
        <button type="button" className="button" onClick={save}>
          {t('Save')}
        </button>
        <label className="button">
          {t('Restore')}
          <input type="file" className="hidden-text" accept=".json" onChange={restore} />
        </label>
      </span>
    </Setting>
  );
};

const Version = () => {
  const [version, setVersion] = useState('');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    getVersion().then(setVersion, () => {});
  }, []);

  const check = async () => {
    setChecking(true);
    try {
      // a newer one opens its own window
      if (!(await ipcRenderer.invoke('check-for-updates')))
        toast.success(t('You have the latest version.'));
    } catch {
      toast.error(t('Could not check for updates. Try again later.'));
    }
    setChecking(false);
  };

  return (
    <Setting group title={`akuse ${version}`}>
      <button type="button" className="button" disabled={checking} onClick={check}>
        {t(checking ? 'Checking' : 'Check for updates')}
      </button>
    </Setting>
  );
};

const Settings = () => {
  const [audio, setAudio] = useSetting('source_flag', 'LATINO');
  const [tint, setTint] = useSetting('tint', TINTS[0]);
  const [covers, setCovers] = useSetting('covers', 'medium');
  const [adult, setAdult] = useSetting('adult_content', true);
  const [confirming, setConfirming] = useState(false);

  return (
    <main className="body-container settings">
      <h1>{t('Settings')}</h1>

      <section>
        <h2>{t('Playback')}</h2>
        <div>
          <Setting
            group
            title={t('Preferred audio')}
            hint={t('You can choose another one on the page of each anime.')}
          >
            <Choice
              label={t('Preferred audio')}
              options={[
                { label: 'Latino', value: 'LATINO' },
                { label: t('Subtitled'), value: 'ANIMEAV1_SUB' },
              ]}
              value={audio}
              onChange={(value) => {
                setAudio(value);
                onSourceChanged();
              }}
            />
          </Setting>
          <Switch name="autoplay_next" initial title={t('Autoplay next episode')} />
          <Switch
            name="auto_skip"
            title={t('Skip intros and endings on their own')}
            hint={t('In the anime whose times are known.')}
          />
          <Seconds
            name="intro_skip_time"
            initial={85}
            options={[60, 75, 80, 85, 90, 95]}
            title={t('Button to skip the intro')}
            hint={t('How far it goes forward when the times of the anime are not known.')}
          />
          <Seconds
            name="key_press_skip"
            initial={5}
            options={[5, 10, 15, 30]}
            title={t(OS.isAndroid ? 'Double tap' : 'Arrow keys')}
            hint={t(
              OS.isAndroid
                ? 'How far the video moves when you tap one side twice.'
                : 'How far the video moves with the left and right arrows.',
            )}
          />
          <Switch
            name="hide_unseen"
            title={t('Hide the image and summary of episodes not watched')}
            hint={t('To avoid spoilers.')}
          />
        </div>
      </section>

      <section>
        <h2>{t('Sources')}</h2>
        <div>
          <Sources adult={adult} />
        </div>
      </section>

      <section>
        <h2>{t('Appearance')}</h2>
        <div>
          <Setting
            group
            title={t('Colour of the app')}
            hint={t('The page of each anime keeps the colour of its cover.')}
          >
            <fieldset className="tints">
              <legend className="hidden-text">{t('Colour of the app')}</legend>
              {TINTS.map((colour, index) => (
                <input
                  key={colour}
                  type="radio"
                  name="tint"
                  aria-label={t(TINT_NAMES[index])}
                  title={t(TINT_NAMES[index])}
                  style={{ background: colour }}
                  checked={tint === colour}
                  onChange={() => {
                    setTint(colour);
                    applyLook();
                  }}
                />
              ))}
            </fieldset>
          </Setting>
          <Setting group title={t('Cover size')}>
            <Choice
              label={t('Cover size')}
              options={[
                { label: t('Small'), value: 'small' },
                { label: t('Medium'), value: 'medium' },
                { label: t('Large'), value: 'large' },
              ]}
              value={covers}
              onChange={(value) => {
                setCovers(value);
                applyLook();
              }}
            />
          </Setting>
          <Switch
            name="less_motion"
            title={t('Less motion')}
            hint={t('Turns off transitions and animations.')}
            onChange={applyLook}
          />
          <Setting title={t('Language')}>
            <Select
              options={LANGUAGES}
              selectedValue={getLanguage()}
              onChange={(language) => {
                setLanguage(language);
                ipcRenderer.send('language-changed');
                window.location.reload();
              }}
            />
          </Setting>
        </div>
      </section>

      <section>
        <h2>{t('Content and account')}</h2>
        <div>
          <Setting title={t('Show adult content')} hint={t('Titles for people over 18.')}>
            <input
              type="checkbox"
              className="switch"
              checked={adult}
              onChange={(event) => setAdult(event.target.checked)}
            />
          </Setting>
          {isAkuseAccount() && (
            <Switch
              name="update_progress"
              initial
              title={t('Update your list as you watch')}
              hint={t('Marks the episode as watched when only the ending is left.')}
            />
          )}
          {!OS.isAndroid && (
            <Switch
              name="discord"
              initial
              title={t('Show what you watch on Discord')}
              hint={t('Titles for people over 18 are never shown.')}
              onChange={() => ipcRenderer.send('update-presence')}
            />
          )}
        </div>
      </section>

      <section>
        <h2>{t('Data and help')}</h2>
        <div>
          <Backup />
          <Setting
            group
            title={t('Clear local history')}
            hint={t(
              'Removes what was watched on this device and the minute each episode was left at. Your list does not change.',
            )}
          >
            <button type="button" className="button" onClick={() => setConfirming(true)}>
              {t('Clear history')}
            </button>
          </Setting>
          <Setting
            group
            title={t('Forget saved searches')}
            hint={t(
              'If an anime opens another series, this makes the app look for all of them again in the sources.',
            )}
          >
            <button
              type="button"
              className="button"
              onClick={() => {
                STORE.set('provider_match_cache', {});
                toast.success(t('Saved searches forgotten'));
              }}
            >
              {t('Forget searches')}
            </button>
          </Setting>
          <Version />
          <Setting group title={t('Something fails, or an anime is missing?')}>
            <button
              type="button"
              className="button"
              onClick={() => ipcRenderer.send('open-issues-url')}
            >
              {t('Report a bug')}
            </button>
          </Setting>
          <Setting group title={t('akuse is free and has no ads.')}>
            <button
              type="button"
              className="button"
              onClick={() => ipcRenderer.send('open-sponsor-url')}
            >
              {t('Support the app')}
            </button>
          </Setting>
        </div>
      </section>

      {confirming && (
        <Dialog
          title={t('Clear the history of this device?')}
          onClose={() => setConfirming(false)}
        >
          <p>{t('This cannot be undone.')}</p>
          <button
            type="button"
            className="button primary"
            onClick={() => {
              setHistory({ entries: {} });
              setConfirming(false);
              toast.success(t('History cleared'));
            }}
          >
            {t('Clear history')}
          </button>
        </Dialog>
      )}
    </main>
  );
};

export default Settings;
