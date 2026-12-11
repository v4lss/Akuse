/**
 * The few `electron` APIs the interface uses, implemented on Tauri.
 * Channels that were handled by Electron's main process live here now;
 * only Discord, saving files and installing updates go to Rust.
 */
import axios from 'axios';
import { invoke } from '@tauri-apps/api/core';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { openUrl } from '@tauri-apps/plugin-opener';
import Store from './store';
import { clientData } from '../modules/clientData';
import { t } from '../modules/i18n';
import {
  OPEN_NEW_ISSUE_URL,
  RELEASES_URL,
  SPONSOR_URL,
} from '../constants/utils';

export type IpcRendererEvent = { sender: null };
type Listener = (event: IpcRendererEvent, ...args: any[]) => void;

const STORE = new Store();
const listeners = new Map<string, Set<Listener>>();
const emit = (channel: string, ...args: any[]) =>
  listeners.get(channel)?.forEach((listener) => listener({ sender: null }, ...args));

// implicit grant: AniList shows the token on its pin page (no client secret)
const AUTH_URL = `https://anilist.co/api/v2/oauth/authorize?client_id=${clientData.clientId}&response_type=token`;
const LATEST_RELEASE_API = 'https://api.github.com/repos/v4lss/Akuse/releases/latest';

/* Discord: the texts are built here (they need the app language) */
const setPresence = async (data: any = {}) => {
  const { getRandomDiscordPhrase } = await import('../modules/utils');
  invoke('set_presence', {
    activity: {
      details: data.details || t('🌸 Watch anime without ads.'),
      state: data.state || getRandomDiscordPhrase(),
      // null: no clock (paused); undefined: counting from now
      startTimestamp:
        data.startTimestamp === null ? null : data.startTimestamp || Date.now(),
      endTimestamp: data.endTimestamp ?? null,
      largeImageKey: data.largeImageKey || 'icon',
      largeImageText: data.largeImageText || 'akuse',
      smallImageKey: data.smallImageKey ?? null,
      buttons: data.buttons || [{ label: t('Download akuse'), url: RELEASES_URL }],
      watching: !!data.watching,
    },
  }).catch(console.error);
};

/** accepts the token itself, or a link / text containing access_token= */
const handleLogin = async (input: unknown) => {
  try {
    const text = String(input ?? '').trim();
    const token = text.match(/access_token=([^&\s]+)/)?.[1] ?? text;
    if (!token) throw new Error('empty token');

    // check it before saving: AniList answers who the token belongs to
    const response = await axios.post(
      'https://graphql.anilist.co',
      { query: '{ Viewer { id } }' },
      { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 },
    );
    if (!response.data?.data?.Viewer?.id) throw new Error('invalid token');

    STORE.set('access_token', token);
    STORE.set('logged', true);
  } catch (error: any) {
    console.log('login failed with error: ' + error.message);
    window.alert(`${t('Login failed')}\n${t('The AniList token is not valid.')}`);
  }
  window.location.reload();
};

/* Updates: newest GitHub release vs this version */
let installerUrl: string | null = null;

const isNewer = (latest: string, current: string) => {
  const a = latest.replace(/^v/, '').split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < 3; i += 1)
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
};

/** newest release: tag, notes and its installer */
const latestRelease = async () => {
  try {
    const { data } = await axios.get(LATEST_RELEASE_API, { timeout: 15000 });
    const installer = data.assets?.find((asset: any) => /-setup\.exe$/i.test(asset.name));
    return { tag: String(data.tag_name), notes: data.body ?? '', installer: installer?.browser_download_url };
  } catch (error) {
    // the API answers 60 requests an hour per address: the releases page
    // has no such limit and redirects to the newest tag
    const page = await axios.get(RELEASES_URL, { timeout: 15000, responseType: 'text' });
    const tag = String(page.request?.responseURL ?? '').match(/\/tag\/(v?\d+\.\d+\.\d+)$/)?.[1];
    if (!tag) throw error;
    const version = tag.replace(/^v/, '');
    return {
      tag,
      notes: '',
      // the name the build gives the installer (scripts/latest-yml.mjs too)
      installer: `https://github.com/v4lss/Akuse/releases/download/${tag}/akuse_${version}_x64-setup.exe`,
    };
  }
};

const checkForUpdates = async () => {
  if (process.env.NODE_ENV !== 'production') return;
  try {
    const release = await latestRelease();
    const current = await getVersion();
    if (!release.installer || !isNewer(release.tag, current)) return;

    installerUrl = release.installer;
    emit('auto-update');
    emit('update-available-info', {
      version: release.tag.replace(/^v/, ''),
      releaseNotes: release.notes,
    });
  } catch (error) {
    const { message, code, response } = (error ?? {}) as any;
    console.log(`update check failed: ${code ?? ''} ${response?.status ?? ''} ${message ?? error}`);
  }
};

const handlers: Record<string, (...args: any[]) => void> = {
  'open-login-url': () => openUrl(AUTH_URL),
  'open-sponsor-url': () => openUrl(SPONSOR_URL),
  'open-issues-url': () => openUrl(OPEN_NEW_ISSUE_URL),
  'handle-login': handleLogin,
  logout: () => {
    STORE.set('logged', false);
    STORE.delete('access_token');
    window.location.reload();
  },
  'update-presence': setPresence,
  'language-changed': () => setPresence(),
  'update-section': (...args) => emit('update-section', ...args),
  'minimize-window': () => getCurrentWindow().minimize(),
  'toggle-maximize-window': () => getCurrentWindow().toggleMaximize(),
  'close-window': () => getCurrentWindow().close(),
  'download-update': () => {
    if (installerUrl) invoke('install_update', { url: installerUrl }).catch(console.error);
  },
};

export const ipcRenderer = {
  send(channel: string, ...args: any[]) {
    const handler = handlers[channel];
    if (handler) Promise.resolve(handler(...args)).catch(console.error);
    else console.warn(`ipc channel not handled: ${channel}`);
  },
  async invoke(channel: string) {
    if (channel === 'get-is-packaged') return process.env.NODE_ENV === 'production';
    throw new Error(`ipc channel not handled: ${channel}`);
  },
  on(channel: string, listener: Listener) {
    if (!listeners.has(channel)) listeners.set(channel, new Set());
    listeners.get(channel)!.add(listener);
    return ipcRenderer;
  },
  removeListener(channel: string, listener: Listener) {
    listeners.get(channel)?.delete(listener);
    return ipcRenderer;
  },
  removeAllListeners(channel: string) {
    listeners.delete(channel);
    return ipcRenderer;
  },
};

/* App start */

// installer download progress, sent by Rust
import('@tauri-apps/api/event').then(({ listen }) =>
  listen('downloading', (event) => emit('downloading', event.payload)),
);

// links that open new windows go to the user's browser; popups from
// embedded players (iframes) never reach this and Rust blocks them
window.open = ((url?: string | URL) => {
  if (url) openUrl(String(url)).catch(console.error);
  return null;
}) as typeof window.open;
document.addEventListener('click', (event) => {
  const link = (event.target as HTMLElement)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (link && (link.target === '_blank' || !link.href.startsWith(window.location.origin))) {
    if (!/^https?:/.test(link.href)) return;
    event.preventDefault();
    openUrl(link.href).catch(console.error);
  }
});

// the player uses the page fullscreen API: make the window follow it
document.addEventListener('fullscreenchange', () => {
  getCurrentWindow().setFullscreen(!!document.fullscreenElement).catch(console.error);
});

// an installed app is not a web page: no reload, page find, print or
// browser menu (dev mode keeps them for debugging)
if (process.env.NODE_ENV === 'production') {
  document.addEventListener(
    'keydown',
    (event) => {
      const key = event.key.toLowerCase();
      const ctrl = event.ctrlKey || event.metaKey;
      if (
        key === 'f5' ||
        key === 'f7' ||
        key === 'f12' ||
        (key === 'browserrefresh') ||
        (ctrl && ['r', 'p', 'f', 'g', 'j', 'u', 's'].includes(key)) ||
        (ctrl && event.shiftKey && ['i', 'c'].includes(key))
      )
        event.preventDefault();
    },
    true,
  );
  // keep the menu in text fields (copy / paste), not on the rest
  document.addEventListener('contextmenu', (event) => {
    const target = event.target as HTMLElement;
    if (!target.closest('input, textarea, [contenteditable="true"]'))
      event.preventDefault();
  });
}

if (STORE.get('logged') !== true) STORE.set('logged', false);
setPresence();
setTimeout(checkForUpdates, 3000);
