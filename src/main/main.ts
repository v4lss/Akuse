import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import Store from 'electron-store';
import { autoUpdater } from 'electron-updater';
import path from 'path';
const DiscordRPC = require('discord-rpc');
import { OPEN_NEW_ISSUE_URL, RELEASES_URL, SPONSOR_URL } from '../constants/utils';
import axios from 'axios';
import { clientData } from '../modules/clientData';
import MenuBuilder from './menu';
import { resolveHtmlPath } from './util';
import { OS } from '../modules/os';
import { getRandomDiscordPhrase } from '../modules/utils';
import { t } from '../modules/i18n';

const STORE = new Store();

app.commandLine.appendSwitch('disable-features', 'OutOfBlinkCors');

// implicit grant: AniList gives the access token directly (shown on its
// pin page, or in the akuse:// link), so no client secret is shipped
const authUrl = `https://anilist.co/api/v2/oauth/authorize?client_id=${clientData.clientId}&response_type=token`;
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.autoRunAppAfterInstall = true;

let mainWindow: BrowserWindow | null = null;

if (process.env.NODE_ENV === 'production') {
  const sourceMapSupport = require('source-map-support');
  sourceMapSupport.install();
}

const isDebug =
  process.env.NODE_ENV === 'development' || process.env.DEBUG_PROD === 'true';

if (isDebug) {
  require('electron-debug')();
}

const RPCEnabled = STORE.get('rich_presence');

const installExtensions = async () => {
  const installer = require('electron-devtools-installer');
  const forceDownload = !!process.env.UPGRADE_EXTENSIONS;
  const extensions = ['REACT_DEVELOPER_TOOLS'];

  return installer
    .default(
      extensions.map((name) => installer[name]),
      forceDownload,
    )
    .catch(console.log);
};

const createWindow = async () => {
  if (isDebug) {
    await installExtensions();
  }

  const RESOURCES_PATH = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(__dirname, '../../assets');

  const getAssetPath = (...paths: string[]): string => {
    return path.join(RESOURCES_PATH, ...paths);
  };

  mainWindow = new BrowserWindow({
    show: false,
    width: 1300,
    height: 850,
    minWidth: 1280,
    minHeight: 720,
    autoHideMenuBar: true,
    frame: OS.isMac,
    titleBarStyle: 'hidden',
    icon: getAssetPath('icon.png'),
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.loadURL(resolveHtmlPath('index.html'));
  // mainWindow.setBackgroundColor('#0c0b0b');

  mainWindow.on('ready-to-show', () => {
    if (!mainWindow) {
      throw new Error('"mainWindow" is not defined');
    }
    if (process.env.START_MINIMIZED) {
      mainWindow.minimize();
    } else {
      mainWindow.show();
      mainWindow.maximize();

      if (STORE.get('logged') !== true) STORE.set('logged', false);

      autoUpdater.checkForUpdates();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const menuBuilder = new MenuBuilder(mainWindow);
  menuBuilder.buildMenu();

  // Open urls in the user's browser
  mainWindow.webContents.setWindowOpenHandler((edata) => {
    // embedded video players (iframes) often try to open ad popups:
    // only open links that come from the app itself
    const referrer = edata.referrer?.url ?? '';
    const fromApp =
      referrer === '' ||
      referrer.startsWith('http://localhost') ||
      referrer.startsWith('file://');

    if (fromApp) shell.openExternal(edata.url);
    return { action: 'deny' };
  });

  // Request headers for video sources (Electron keeps only ONE listener
  // per session, so every rule goes here). Hosts are matched in code, as
  // these sites change domains often (uqload.is -> .vc, vwv. -> ww1.):
  //  - MP4Upload and Uqload reject the app's localhost Referer:
  //    request their files without one, like a direct link
  //  - HenaoJara only answers its server list to its own pages
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    { urls: ['https://*/*', 'http://*/*'] },
    (details, callback) => {
      const { hostname, pathname, origin } = new URL(details.url);
      const requestHeaders = { ...details.requestHeaders };

      if (/(^|\.)(mp4upload\.com|uqload\.[a-z]+)$/.test(hostname)) {
        delete requestHeaders.Referer;
        delete requestHeaders.referer;
      } else if (/(^|\.)henaojara\.[a-z]+$/.test(hostname) && pathname === '/hj') {
        requestHeaders.Referer = `${origin}/`;
        requestHeaders.Origin = origin;
        requestHeaders['X-Requested-With'] = 'XMLHttpRequest';
      }
      callback({ requestHeaders });
    },
  );

  // never let an embedded page redirect the whole app window
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://'))
      event.preventDefault();
  });
};

ipcMain.handle('get-is-packaged', async () => {
  return app.isPackaged;
});

ipcMain.on('open-login-url', () => {
  require('electron').shell.openExternal(authUrl);
});

ipcMain.on('logout', () => {
  STORE.set('logged', false);
  STORE.delete('access_token');
  console.log('Logged Out! Relaunching app...');

  if (mainWindow) mainWindow.reload();
});

ipcMain.on('handle-login', async (event, code) => {
  await handleLogin(code);

  if (mainWindow) {
    mainWindow.reload();
  }
});

ipcMain.on('open-sponsor-url', () => {
  require('electron').shell.openExternal(SPONSOR_URL);
});

ipcMain.on('open-issues-url', () => {
  require('electron').shell.openExternal(OPEN_NEW_ISSUE_URL);
});

app.on('window-all-closed', () => {
  // Respect the OSX convention of having the application in memory even
  // after all windows have been closed
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app
  .whenReady()
  .then(() => {
    createWindow();
    app.on('activate', () => {
      // On macOS it's common to re-create a window in the app when the
      // dock icon is clicked and there are no other windows open.
      if (mainWindow === null) createWindow();
    });
  })
  .catch(console.log);

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('akuse', process.execPath, [
      path.resolve(process.argv[1]),
    ]);
  }
} else {
  app.setAsDefaultProtocolClient('akuse');
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', async (event, commandLine, workingDirectory) => {
    // Someone tried to run a second instance, we should focus our window.
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }

    try {
      const link = commandLine.find((el) => el.includes('access_token='));
      if (link) await handleLogin(link);

      if (mainWindow) {
        mainWindow.reload();
      }
    } catch (error: any) {
      console.log('something went wrong second-instance', error.message);
    }
  });
}

// Handle the protocol. In this case, we choose to show an Error Box.
app.on('open-url', async (event, url) => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }

  try {
    if (url.includes('access_token=')) {
      await handleLogin(url);

      if (mainWindow) {
        mainWindow.reload();
      }
    } else {
      throw new Error('Access token not found in deep link url');
    }
  } catch (error: any) {
    // the commandLine is array of strings in which last element is deep link url
    dialog.showErrorBox(
      'Login failed',
      'An error occurred while trying to log in.',
    );
    console.log('login failed error:', error.message);
  }
});

/** accepts the token itself, or a link / text containing access_token= */
async function handleLogin(input: any) {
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
    dialog.showErrorBox(t('Login failed'), t('The AniList token is not valid.'));
  }
}

// Handle window controls via IPC
ipcMain.on('shell:open', () => {
  const pageDirectory = __dirname.replace('app.asar', 'app.asar.unpacked')
  const pagePath = path.join('file://', pageDirectory, 'index.html');
  shell.openExternal(pagePath);
});

// controls handlers

ipcMain.on('minimize-window', () => {
  mainWindow?.minimize();
});

ipcMain.on('toggle-maximize-window', () => {
  mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize();
});

ipcMain.on('close-window', () => {
  mainWindow?.close();
});

/* AUTO UPDATING */

autoUpdater.on('update-available', (info) => {
  if (!mainWindow) return;

  mainWindow.webContents.send('console-log', info);

  mainWindow.webContents.send('auto-update');
  mainWindow.webContents.send('update-available-info', info);
});

autoUpdater.on('update-downloaded', (info) => {
  autoUpdater.quitAndInstall();
});

autoUpdater.on('download-progress', (info) => {
  if (!mainWindow) return;
  mainWindow.webContents.send('downloading', info);
});

autoUpdater.on('error', (info) => {
  if (!mainWindow) return;
  mainWindow.webContents.send('console-log', info);
});

ipcMain.on('download-update', async () => {
  let pth = await autoUpdater.downloadUpdate();
  if (!mainWindow) return;
  mainWindow.webContents.send('console-log', pth);
});

ipcMain.on('update-section', (event, ...args) => {
  if(!mainWindow) return;
  mainWindow.webContents.send('update-section', ...args);
});

/* DISCORD RPC */

const clientId = '1256111110151475241';

const RPC = new DiscordRPC.Client({ transport: 'ipc' });
DiscordRPC.register(clientId);

// startTimestamp null: no time shown (paused); endTimestamp: episode end
async function setActivity(details?: string, state?: string, startTimestamp?: number | null, largeImageKey?: string, largeImageText?: string, smallImageKey?: string, instance?: boolean, buttons?: any[], endTimestamp?: number) {
  if (!RPC || !mainWindow) {
    return;
  }


  RPC.setActivity({
    details: details || t('🌸 Watch anime without ads.'),
    state: state || getRandomDiscordPhrase(),
    startTimestamp: startTimestamp === null ? undefined : startTimestamp || Date.now(),
    endTimestamp,
    largeImageKey: largeImageKey || 'icon',
    largeImageText: largeImageText || 'akuse',
    smallImageKey: smallImageKey,
    instance: instance || false,
    buttons: buttons || [
      {
        label: t('Download akuse'),
        url: RELEASES_URL,
      },
    ],
  });
}

RPC.on('ready', () => {
  setActivity();
});
RPC.login({ clientId }).catch(console.error);

// app language changed in Settings: show the Discord status in it
ipcMain.on('language-changed', () => {
  setActivity();
});

ipcMain.on('update-presence', (event, data) => {
  setActivity(data.details, data.state, data.startTimestamp, data.largeImageKey, data.largeImageText, data.smallImageKey, data.instance, data.buttons, data.endTimestamp);
})
