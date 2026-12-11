import './styles/AccountModal.css';

import {
  faEnvelope,
  faKey,
  faRightToBracket,
  faUserPlus,
} from '@fortawesome/free-solid-svg-icons';
import { FormEvent, useRef, useState } from 'react';
import ReactDOM from 'react-dom';

import {
  logIn,
  resendConfirmation,
  resetPassword,
  sendResetCode,
  signUp,
} from '../../../modules/akuseAccount';
import { t } from '../../../modules/i18n';
import { ButtonMain } from '../Buttons';
import { ModalPage, ModalPageShadow, ModalPageSizeableContent } from './Modal';

const modalsRoot = document.getElementById('modals-root');

type Mode = 'login' | 'signup' | 'forgot' | 'reset';

const TITLES: Record<Mode, string> = {
  login: 'Log-In',
  signup: 'Create account',
  forgot: 'Recover password',
  reset: 'New password',
};

const BUTTONS: Record<Mode, string> = {
  login: 'Log-In',
  signup: 'Create account',
  forgot: 'Send code',
  reset: 'Save password',
};

const ICONS = {
  login: faRightToBracket,
  signup: faUserPlus,
  forgot: faEnvelope,
  reset: faKey,
};

const AccountModal: React.FC<{
  show: boolean;
  onClose: () => void;
}> = ({ show, onClose }) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const switchTo = (next: Mode) => {
    setMode(next);
    setMessage('');
    setPassword('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setMessage('');
    const address = email.trim();
    let result: string | null = null;
    if (mode === 'signup') result = await signUp(address, password, username.trim());
    else if (mode === 'login') result = await logIn(address, password);
    else if (mode === 'forgot') {
      result = await sendResetCode(address);
      if (!result) {
        switchTo('reset');
        setMessage(t('If that email has an account, we sent it a code.'));
      }
    } else result = await resetPassword(address, code.trim(), password);
    if (result === 'Email not confirmed') {
      result = (await resendConfirmation(address)) ?? 'resent';
    }
    setLoading(false);
    if (result === 'confirm') {
      switchTo('login');
      setMessage(t('Account created. Open the email we sent you, press the button, then log in here.'));
    } else if (result === 'resent') {
      setMessage(t('Your email is not confirmed yet. We sent you the email again.'));
    } else if (result) setMessage(t(result));
  };

  const emailField = (
    <label>
      <span>{t('Email')}</span>
      <input
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
    </label>
  );

  return ReactDOM.createPortal(
    <>
      <ModalPageShadow show={show} />
      <ModalPage show={show} modalRef={modalRef} closeModal={onClose}>
        <ModalPageSizeableContent
          width={400}
          closeModal={onClose}
          title={t(TITLES[mode])}
        >
          <form className="auth-code-modal-content account-form" onSubmit={submit}>
            {mode === 'signup' && (
              <label>
                <span>{t('Username')}</span>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                />
              </label>
            )}

            {mode !== 'reset' && emailField}

            {mode === 'reset' && (
              <label>
                <span>{t('Code from the email')}</span>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  pattern="[0-9]{6,10}"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </label>
            )}

            {mode !== 'forgot' && (
              <label>
                <span>{mode === 'reset' ? t('New password') : t('Password')}</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
            )}

            {message && (
              <p className="account-message" role="alert">
                {message}
              </p>
            )}

            <div className="log-in-wrapper">
              <ButtonMain
                type="submit"
                text={loading ? t('Please wait...') : t(BUTTONS[mode])}
                tint="light"
                icon={ICONS[mode]}
                disabled={loading}
              />
            </div>

            <div className="account-links">
              {mode === 'login' ? (
                <>
                  <button
                    type="button"
                    className="account-link"
                    onClick={() => switchTo('signup')}
                  >
                    {t("I don't have an account")}
                  </button>
                  <button
                    type="button"
                    className="account-link"
                    onClick={() => switchTo('forgot')}
                  >
                    {t('I forgot my password')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="account-link"
                  onClick={() => switchTo('login')}
                >
                  {mode === 'signup'
                    ? t('I already have an account')
                    : t('Back to log in')}
                </button>
              )}
            </div>
          </form>
        </ModalPageSizeableContent>
      </ModalPage>
    </>,
    modalsRoot!,
  );
};

export default AccountModal;
