import Store from 'electron-store';

import { createBackup, restoreBackup } from '../modules/backup';
import { getHistoryEntries, setHistory } from '../modules/history';

jest.mock('electron-store', () => {
  const data: Record<string, any> = {};
  return class {
    static data = data;
    get(key: string) { return data[key]; }
    set(key: string, value: any) { data[key] = value; }
    has(key: string) { return key in data; }
  };
});
const { data } = Store as unknown as { data: Record<string, any> };

const anime = (id: number, history: object) => ({ data: { media: { id } }, history }) as any;
const at = (time: number, timestamp: number) => ({ time, timestamp });

test('a backup has the history and settings, not the session', () => {
  Object.assign(data, { tint: '#fff', access_token: 'secret', account: 'akuse', logged: true });
  setHistory({ entries: { 1: anime(1, { 1: at(60, 5) }) } });
  const text = createBackup();
  expect(text).not.toMatch(/secret|access_token|logged|account/);
  expect(JSON.parse(text)).toMatchObject({ settings: { tint: '#fff' }, history: { 1: {} } });
});

test('restoring adds to what there is: the last time of each episode stays', () => {
  setHistory({ entries: { 1: anime(1, { 1: at(60, 5), 2: at(70, 9) }) } });
  const saved = JSON.stringify({
    app: 'akuse',
    history: { 1: anime(1, { 1: at(90, 8), 2: at(10, 2) }), 7: anime(7, { 3: at(30, 1), x: at(1, 1), 4: { time: 'no' } }), 8: 'broken' },
    settings: { tint: 5, covers: 'large', access_token: 'other' },
  });
  expect(restoreBackup(saved)).toBe(2);
  expect(getHistoryEntries()).toEqual({
    1: anime(1, { 1: at(90, 8), 2: at(70, 9) }),
    7: anime(7, { 3: at(30, 1) }),
  });
  // of the wrong type, or not a setting: ignored
  expect(data).toMatchObject({ tint: '#fff', covers: 'large', access_token: 'secret' });
});

test('any other file is rejected and nothing changes', () => {
  setHistory({ entries: {} });
  for (const text of ['', '{', 'null', '[]', '{"history":{}}', '{"app":"akuse"}', '{"app":"akuse","history":[]}'])
    expect(restoreBackup(text)).toBeNull();
  expect(getHistoryEntries()).toEqual({});
});
