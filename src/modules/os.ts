const isLinux = process.platform === 'linux';
const isMac = process.platform === 'darwin';
const isWindows = process.platform === 'win32';
const isAndroid = process.platform === 'android';

export const OS = {
  isLinux,
  isMac,
  isWindows,
  isAndroid,
};

declare global {
  interface Window {
    /** what src-tauri/android/.../MainActivity.kt offers to the page */
    android?: {
      player(open: boolean, playing: boolean): void;
      save(name: string, text: string): void;
      install(): void;
    };
  }
}
