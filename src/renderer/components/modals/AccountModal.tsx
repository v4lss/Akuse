import { FormEvent, useState } from 'react';

import {
  logIn,
  resendConfirmation,
  resetPassword,
  sendResetCode,
  signUp,
} from '../../../modules/akuseAccount';
import { t } from '../../../modules/i18n';
import Dialog from './Dialog';

export type AccountMode = 'login' | 'signup' | 'forgot' | 'reset';

const TITLES: Record<AccountMode, string> = {
  login: 'Log-In',
  signup: 'Create account',
  forgot: 'Recover password',
  reset: 'New password',
};

const BUTTONS: Record<AccountMode, string> = {
  login: 'Log-In',
  signup: 'Create account',
  forgot: 'Send code',
  reset: 'Save password',
};

const AccountModal: React.FC<{
  mode: 'login' | 'signup';
  onClose: () => void;
}> = ({ mode: first, onClose }) => {
  const [mode, setMode] = useState<AccountMode>(first);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const switchTo = (next: AccountMode) => {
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
    if (result === 'Email not confirmed')
      result = (await resendConfirmation(address)) ?? 'resent';
    setLoading(false);
    if (result === 'confirm') {
      switchTo('login');
      setMessage(
        t('Account created. Open the email we sent you, press the button, then log in here.'),
      );
    } else if (result === 'resent')
      setMessage(t('Your email is not confirmed yet. We sent you the email again.'));
    else if (result) setMessage(t(result));
  };

  return (
    <Dialog title={t(TITLES[mode])} onClose={onClose}>
      <form onSubmit={submit}>
        {mode === 'signup' && (
          <label className="field">
            <span>{t('Username')}</span>
            <input
              type="text"
              className="input"
              required
              minLength={3}
              maxLength={24}
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
        )}

        {mode === 'reset' ? (
          <label className="field">
            <span>{t('Code from the email')}</span>
            <input
              type="text"
              className="input"
              required
              inputMode="numeric"
              pattern="[0-9]{6,10}"
              autoComplete="one-time-code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
        ) : (
          <label className="field">
            <span>{t('Email')}</span>
            <input
              type="email"
              className="input"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
        )}

        {mode !== 'forgot' && (
          <label className="field">
            <span>{t(mode === 'reset' ? 'New password' : 'Password')}</span>
            <input
              type="password"
              className="input"
              required
              minLength={8}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
        )}

        {message && <p role="alert">{message}</p>}

        <button type="submit" className="button primary" disabled={loading}>
          {t(loading ? 'Please wait...' : BUTTONS[mode])}
        </button>
      </form>

      <div className="actions">
        {mode === 'login' ? (
          <>
            <button type="button" className="link" onClick={() => switchTo('signup')}>
              {t("I don't have an account")}
            </button>
            <button type="button" className="link" onClick={() => switchTo('forgot')}>
              {t('I forgot my password')}
            </button>
          </>
        ) : (
          <button type="button" className="link" onClick={() => switchTo('login')}>
            {t(mode === 'signup' ? 'I already have an account' : 'Back to log in')}
          </button>
        )}
      </div>
    </Dialog>
  );
};

export default AccountModal;
