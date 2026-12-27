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
import { OS } from '../modules/os';
import { logOut } from '../modules/akuseAccount';
import { idlePresence } from '../modules/presence';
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

const LATEST_RELEASE_API = 'https://api.github.com/repos/v4lss/Akuse/releases/latest';

/** what Discord shows; null: the viewer turned it off */
const setPresence = (activity: object = idlePresence()) => {
  if (OS.isAndroid) return;
  invoke('set_presence', {
    activity: STORE.get('discord') === false ? null : activity,
  }).catch(console.error);
};

/* Updates: newest GitHub release vs this version */
let installerUrl: string | null = null;
/** how its name ends in the release */
const INSTALLER = OS.isAndroid ? '_android.apk' : '_x64-setup.exe';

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
    const installer = data.assets?.find((asset: any) => asset.name.endsWith(INSTALLER));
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
      // the name the build gives it (also in scripts/latest-yml.mjs and android.yml)
      installer: `https://github.com/v4lss/Akuse/releases/download/${tag}/akuse_${version}${INSTALLER}`,
    };
  }
};

/** opens the window of the newer version, if there is one */
const checkForUpdates = async (): Promise<boolean> => {
  const release = await latestRelease();
  const current = await getVersion();
  if (!release.installer || !isNewer(release.tag, current)) return false;

  installerUrl = release.installer;
  emit('auto-update');
  emit('update-available-info', {
    version: release.tag.replace(/^v/, ''),
    releaseNotes: release.notes,
  });
  return true;
};

/** Windows closes akuse to install it, Android asks the person before; the rest
    get theirs from the releases page */
const downloadUpdate = async () => {
  if (!OS.isWindows && !OS.isAndroid) return openUrl(RELEASES_URL);
  await invoke('install_update', { url: installerUrl });
  // Android opens nothing for an app that is not on screen
  if (document.hidden)
    await new Promise((resolve) => {
      document.addEventListener('visibilitychange', resolve, { once: true });
    });
  window.android?.install();
};

const handlers: Record<string, (...args: any[]) => void> = {
  'open-sponsor-url': () => openUrl(SPONSOR_URL),
  'open-issues-url': () => openUrl(OPEN_NEW_ISSUE_URL),
  logout: () => logOut(),
  'update-presence': setPresence,
  'language-changed': () => setPresence(),
  'update-section': (...args) => emit('update-section', ...args),
  'minimize-window': () => getCurrentWindow().minimize(),
  'toggle-maximize-window': () => getCurrentWindow().toggleMaximize(),
  'close-window': () => getCurrentWindow().close(),
};

export const ipcRenderer = {
  send(channel: string, ...args: any[]) {
    const handler = handlers[channel];
    if (handler) Promise.resolve(handler(...args)).catch(console.error);
    else console.warn(`ipc channel not handled: ${channel}`);
  },
  async invoke(channel: string) {
    if (channel === 'check-for-updates') return checkForUpdates();
    if (channel === 'download-update') return downloadUpdate();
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

// AniList logins are gone: older sessions start logged out (local history stays)
if (STORE.get('account') !== 'akuse') {
  STORE.set('logged', false);
  STORE.delete('access_token');
}
setPresence();
if (process.env.NODE_ENV === 'production')
  setTimeout(
    () =>
      checkForUpdates().catch((error) => {
        const { message, code, response } = (error ?? {}) as any;
        console.log(`update check failed: ${code ?? ''} ${response?.status ?? ''} ${message ?? error}`);
      }),
    3000,
  );
