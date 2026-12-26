import { ChangeEvent, FormEvent, useContext, useState } from 'react';

import {
  AVATAR_TYPES,
  logOut,
  setAvatar,
  setPassword,
  setUsername,
} from '../../../modules/akuseAccount';
import { t } from '../../../modules/i18n';
import { ViewerContext } from '../../viewer';
import Dialog from './Dialog';

/** the account: photo, name, password and leaving it */
const ProfileModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { viewer, reload } = useContext(ViewerContext);
  const [name, setName] = useState(viewer?.name ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const save = async (change: () => Promise<string | null>, done: string) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    const error = await change().catch((reason) => reason?.message ?? String(reason));
    setBusy(false);
    setMessage(t(error ?? done));
    if (!error) reload();
  };

  const changePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) save(() => setAvatar(file), 'Photo updated.');
  };

  const changeName = (event: FormEvent) => {
    event.preventDefault();
    save(() => setUsername(name.trim()), 'Name updated.');
  };

  const changePassword = (event: FormEvent) => {
    event.preventDefault();
    save(async () => {
      const error = await setPassword(newPassword);
      if (!error) setNewPassword('');
      return error;
    }, 'Password changed.');
  };

  return (
    <Dialog title={t('Your account')} onClose={onClose}>
      <p className="selectable">{viewer?.email}</p>

      <label className="button">
        {t('Change photo')}
        <input
          type="file"
          className="hidden-text"
          accept={AVATAR_TYPES.join(',')}
          disabled={busy}
          onChange={changePhoto}
        />
      </label>

      <form className="with-button" onSubmit={changeName}>
        <label className="field">
          <span>{t('Username')}</span>
          <input
            type="text"
            className="input"
            required
            minLength={3}
            maxLength={24}
            autoComplete="username"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={busy || name === viewer?.name}>
          {t('Save')}
        </button>
      </form>

      <form className="with-button" onSubmit={changePassword}>
        <label className="field">
          <span>{t('New password')}</span>
          <input
            type="password"
            className="input"
            required
            minLength={8}
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </label>
        <button type="submit" className="button" disabled={busy}>
          {t('Change')}
        </button>
      </form>

      <p role="status">{busy ? t('Please wait...') : message}</p>

      <button type="button" className="button quiet" onClick={() => logOut()}>
        {t('Log Out')}
      </button>
    </Dialog>
  );
};

export default ProfileModal;
