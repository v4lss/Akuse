/**
 * electron-store for Tauri: same sync get/set API, data kept in memory.
 * Loaded at startup from Rust (akstore scheme, sync request); each change
 * goes to Rust as one key (`store_set`), not the whole file.
 */
import { convertFileSrc, invoke } from '@tauri-apps/api/core';

const loadInitial = (): Record<string, any> => {
  try {
    const request = new XMLHttpRequest();
    // http://akstore.localhost on Windows and Android, akstore://localhost on Linux
    request.open('GET', convertFileSrc('', 'akstore'), false);
    request.send();
    return JSON.parse(request.responseText) ?? {};
  } catch (error) {
    console.error('Could not load settings', error);
    return {};
  }
};

const data: Record<string, any> = loadInitial();

// only the changed key goes to Rust, which writes the file in the background
const send = (command: string, args: Record<string, unknown> = {}) =>
  invoke(command, args).catch(console.error);

export default class Store {
  // electron-store options (defaults, name...) are not used by the app
  constructor(_options?: unknown) {}

  get store() {
    return data;
  }

  get(key: string, defaultValue?: any) {
    return key in data ? data[key] : defaultValue;
  }

  set(key: string | Record<string, any>, value?: any) {
    const entries = typeof key === 'object' ? Object.entries(key) : [[key, value]];
    for (const [name, item] of entries) {
      data[name] = item;
      send('store_set', { key: name, value: item ?? null });
    }
  }

  has(key: string) {
    return key in data;
  }

  delete(key: string) {
    delete data[key];
    send('store_delete', { key });
  }

  clear() {
    Object.keys(data).forEach((key) => delete data[key]);
    send('store_clear');
  }
}
