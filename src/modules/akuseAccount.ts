import { createClient } from '@supabase/supabase-js';
import Store from 'electron-store';

import { browserFetch } from '../tauri/http';
import type { MediaListStatus } from '../types/anilistGraphQLTypes';

/**
 * akuse's own accounts (Supabase): sign up, log in and the user's list.
 * Anime data still comes from AniList's public API.
 */

const SUPABASE_URL = 'https://rhyouglfkvjefllrcrng.supabase.co';
// publishable key: made to ship inside apps, row level security guards the data
const SUPABASE_KEY = 'sb_publishable_STCcgysrbvieMrMBh6wjVw_jPkv9zO6';

const STORE: any = new Store();

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: browserFetch },
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

export const isAkuseAccount = () =>
  STORE.get('account') === 'akuse' && STORE.get('logged') === true;

interface Row {
  media_id: number;
  status: MediaListStatus;
  progress: number;
  score: number | null;
  updated_at: string;
}

const rows = new Map<number, Row>();
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** calls back when an anime is added to the list, changed or removed */
export const onListChange = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const userId = async () => {
  const { data, error } = await supabase.auth.getSession();
  // could not renew it (no connection): keep the user logged in
  if (error) throw error;
  if (!data.session) {
    // the session expired or was revoked: back to logged out
    logOut();
    throw new Error('akuse session expired');
  }
  return data.session.user;
};

export const loadList = () =>
  (loaded ??= (async () => {
    await userId();
    const { data, error } = await supabase
      .from('anime_list')
      .select('media_id,status,progress,score,updated_at');
    if (error) throw error;
    rows.clear();
    data.forEach((row) => rows.set(row.media_id, row as Row));
  })().catch((error) => {
    loaded = null;
    throw error;
  }));

/** the same shape AniList gives in media.mediaListEntry (id = mediaId here) */
export const listEntry = (mediaId: number) => {
  const row = rows.get(mediaId);
  return row
    ? {
        id: row.media_id,
        mediaId: row.media_id,
        status: row.status,
        progress: row.progress,
        score: (row.score ?? 0) / 10,
      }
    : null;
};

/** list rows with these statuses, last changed first */
export const listRows = async (statuses: MediaListStatus[]) => {
  await loadList();
  return [...rows.values()]
    .filter((row) => statuses.includes(row.status))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
};

export const saveEntry = async (
  mediaId: number,
  changes: { status?: MediaListStatus; progress?: number; score?: number },
): Promise<number | null> => {
  try {
    await loadList();
    const user = await userId();
    const previous = rows.get(mediaId);
    const row: Row = {
      media_id: mediaId,
      status: changes.status ?? previous?.status ?? 'CURRENT',
      progress: changes.progress ?? previous?.progress ?? 0,
      score: changes.score ?? previous?.score ?? null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from('anime_list')
      .upsert({ ...row, user_id: user.id }, { onConflict: 'user_id,media_id' });
    if (error) throw error;
    rows.set(mediaId, row);
    listeners.forEach((listener) => listener());
    return mediaId;
  } catch (error) {
    console.log('list update failed: ' + (error as Error).message);
    return null;
  }
};

export const deleteEntry = async (mediaId: number): Promise<boolean> => {
  try {
    await loadList();
    const { error } = await supabase.from('anime_list').delete().eq('media_id', mediaId);
    if (error) throw error;
    rows.delete(mediaId);
    listeners.forEach((listener) => listener());
    return true;
  } catch (error) {
    console.log('list delete failed: ' + (error as Error).message);
    return false;
  }
};

export const viewerInfo = async () => {
  const user = await userId();
  const avatar = user.user_metadata?.avatar_url as string | undefined;
  return {
    id: 1,
    name: (user.user_metadata?.username as string) || user.email?.split('@')[0] || '',
    email: user.email ?? '',
    avatar: avatar ? { medium: avatar, large: avatar } : {},
    since: user.created_at,
    favourites: (user.user_metadata?.favourites ?? []) as number[],
    options: { displayAdultContent: STORE.get('adult_content') === true },
  };
};

/* Profile: every function returns an error to show, or null */

export const setUsername = async (username: string) => {
  const { error } = await supabase.auth.updateUser({ data: { username } });
  return error?.message ?? null;
};

/** anime shown on the profile */
export const setFavourites = async (favourites: number[]) => {
  const { error } = await supabase.auth.updateUser({ data: { favourites } });
  return error?.message ?? null;
};

export const setPassword = async (password: string) => {
  const { error } = await supabase.auth.updateUser({ password });
  return error?.message ?? null;
};

export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export const setAvatar = async (file: File) => {
  if (!AVATAR_TYPES.includes(file.type)) return 'Use a PNG, JPG, WEBP or GIF image.';
  if (file.size > AVATAR_MAX_BYTES) return 'The image must be under 2 MB.';
  const user = await userId();
  // one file per user, in a folder named after them (storage rules check it)
  const path = `${user.id}/avatar`;
  const upload = await supabase.storage
    .from('avatars')
    .upload(path, file, { upsert: true, contentType: file.type });
  if (upload.error) return upload.error.message;
  const { publicUrl } = supabase.storage.from('avatars').getPublicUrl(path).data;
  // the URL never changes, so a version makes the new picture show up
  const { error } = await supabase.auth.updateUser({
    data: { avatar_url: `${publicUrl}?v=${Date.now()}` },
  });
  return error?.message ?? null;
};

/* Forgotten password: a 6-digit code by email, typed into the app */

export const sendResetCode = async (email: string) => {
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  return error?.message ?? null;
};

export const resetPassword = async (email: string, code: string, password: string) => {
  const verify = await supabase.auth.verifyOtp({ email, token: code, type: 'recovery' });
  if (verify.error) return verify.error.message;
  const error = await setPassword(password);
  if (error) return error;
  startSession();
  return null;
};

export const resendConfirmation = async (email: string) => {
  const { error } = await supabase.auth.resend({ type: 'signup', email });
  return error?.message ?? null;
};

const startSession = () => {
  STORE.delete('access_token');
  STORE.set('account', 'akuse');
  STORE.set('logged', true);
  window.location.reload();
};

/** returns an error to show, or 'confirm' when the email must be confirmed first */
export const signUp = async (email: string, password: string, username: string) => {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  });
  if (error) return error.message;
  if (!data.session) return 'confirm';
  startSession();
  return null;
};

export const logIn = async (email: string, password: string) => {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return error.message;
  startSession();
  return null;
};

export const logOut = async () => {
  STORE.set('logged', false);
  STORE.delete('account');
  rows.clear();
  loaded = null;
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  window.location.reload();
};
