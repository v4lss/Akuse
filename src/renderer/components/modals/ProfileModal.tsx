import './styles/AccountModal.css';

import {
  faCheck,
  faKey,
  faRightFromBracket,
} from '@fortawesome/free-solid-svg-icons';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';

import {
  AVATAR_TYPES,
  logOut,
  setAvatar,
  setPassword,
  setUsername,
  viewerInfo,
} from '../../../modules/akuseAccount';
import { t } from '../../../modules/i18n';
import { ButtonMain } from '../Buttons';
import { ModalPage, ModalPageShadow, ModalPageSizeableContent } from './Modal';

const modalsRoot = document.getElementById('modals-root');

type Status = { text: string; error: boolean } | null;

const ProfileModal: React.FC<{
  show: boolean;
  onClose: () => void;
  onChange: () => void;
}> = ({ show, onClose, onChange }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState('');
  const [avatar, setAvatarUrl] = useState<string>();
  const [name, setName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState<'photo' | 'name' | 'password' | null>(null);
  const [status, setStatus] = useState<Status>(null);

  useEffect(() => {
    if (!show) return;
    setStatus(null);
    viewerInfo()
      .then((info) => {
        setEmail(info.email);
        setName(info.name);
        setAvatarUrl(info.avatar.medium);
      })
      .catch(() => setStatus({ text: t('Could not load your profile.'), error: true }));
  }, [show]);

  const finish = (error: string | null, done: string) => {
    setBusy(null);
    setStatus(error ? { text: t(error), error: true } : { text: t(done), error: false });
    if (!error) onChange();
  };

  const changePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    setBusy('photo');
    const error = await setAvatar(file);
    if (!error) setAvatarUrl((await viewerInfo()).avatar.medium);
    finish(error, 'Photo updated.');
  };

  const changeName = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy('name');
    finish(await setUsername(name.trim()), 'Name updated.');
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy('password');
    const error = await setPassword(newPassword);
    if (!error) setNewPassword('');
    finish(error, 'Password changed.');
  };

  return ReactDOM.createPortal(
    <>
      <ModalPageShadow show={show} />
      <ModalPage show={show} modalRef={modalRef} closeModal={onClose}>
        <ModalPageSizeableContent width={420} closeModal={onClose} title={t('Profile')}>
          <div className="auth-code-modal-content account-form profile">
            <div className="profile-photo">
              {avatar ? (
                <img src={avatar} alt="" width={72} height={72} />
              ) : (
                <span className="profile-initial" aria-hidden="true">
                  {name.charAt(0) || '?'}
                </span>
              )}
              <div>
                <p className="profile-email">{email}</p>
                <input
                  id="profile-photo-input"
                  className="visually-hidden"
                  type="file"
                  accept={AVATAR_TYPES.join(',')}
                  onChange={changePhoto}
                  disabled={busy !== null}
                />
                <label htmlFor="profile-photo-input" className="account-link">
                  {busy === 'photo' ? t('Uploading...') : t('Change photo')}
                </label>
              </div>
            </div>

            <form onSubmit={changeName} className="profile-row">
              <label>
                <span>{t('Username')}</span>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  autoComplete="username"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <ButtonMain
                type="submit"
                text={t('Save')}
                aria-busy={busy === 'name'}
                tint="light"
                icon={faCheck}
                disabled={busy !== null}
              />
            </form>

            <form onSubmit={changePassword} className="profile-row">
              <label>
                <span>{t('New password')}</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                />
              </label>
              <ButtonMain
                type="submit"
                text={t('Change')}
                aria-busy={busy === 'password'}
                tint="light"
                icon={faKey}
                disabled={busy !== null}
              />
            </form>

            {status && (
              <p
                className={`account-message ${status.error ? 'error' : ''}`}
                role={status.error ? 'alert' : 'status'}
              >
                {status.text}
              </p>
            )}

            <div className="log-in-wrapper">
              <ButtonMain
                text={t('Log Out')}
                tint="primary"
                icon={faRightFromBracket}
                onClick={() => logOut()}
              />
            </div>
          </div>
        </ModalPageSizeableContent>
      </ModalPage>
    </>,
    modalsRoot!,
  );
};

export default ProfileModal;
