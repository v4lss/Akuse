import type { IVideo } from '@consumet/extensions';
import { invoke } from '@tauri-apps/api/core';
import axios from 'axios';

/**
 * Extractors for video hosts that expose a direct, publicly
 * downloadable file, so it can be played by akuse's own player.
 */

/** MP4Upload: the embed page contains the direct .mp4 URL */
export const extractMp4Upload = async (
  embedUrl: string,
): Promise<string | null> => {
  try {
    const { data: html } = await axios.get(embedUrl, {
      timeout: 20000,
      responseType: 'text',
    });
    const match = String(html).match(
      /https?:\/\/[a-z0-9.-]*mp4upload\.com(?::\d+)?\/d\/[^"'\s]+\/video\.mp4/i,
    );
    return match ? match[0] : null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

/**
 * Voe hides its sources in a JSON string encoded as: base64(reverse(shift+3(
 * base64(json)))), with filler marks added and ROT13 applied on top.
 */
export const decodeVoe = (encoded: string): any => {
  const rot13 = encoded.replace(/[a-zA-Z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
  });
  const clean = rot13.replace(/@\$|\^\^|~@|%\?|\*~|!!|#&/g, '');
  const shifted = Array.from(atob(clean), (c) =>
    String.fromCharCode(c.charCodeAt(0) - 3),
  ).join('');
  const bytes = Uint8Array.from(atob(shifted.split('').reverse().join('')), (c) =>
    c.charCodeAt(0),
  );
  return JSON.parse(new TextDecoder().decode(bytes));
};

/** original name of the file: the title of its page */
const titleOf = (html: string) => html.match(/<title>([^<]*)/)?.[1] ?? '';

/** Voe: the embed redirects to a mirror domain whose page has the sources */
export const extractVoe = async (embedUrl: string): Promise<IVideo | null> => {
  try {
    const get = async (url: string) =>
      String((await axios.get(url, { timeout: 15000, responseType: 'text' })).data);
    let html = await get(embedUrl);
    const mirror = html.match(/window\.location\.href\s*=\s*'([^']+)'/);
    if (mirror) html = await get(mirror[1]);

    const payload = html.match(
      /<script type="application\/json">\s*(\[[\s\S]*?\])\s*<\/script>/,
    );
    if (!payload) return null;
    const data = decodeVoe(JSON.parse(payload[1])[0]);
    const title = titleOf(html);
    // the direct .mp4 allows seeking through the proxy; HLS as backup
    if (data.direct_access_url)
      return { url: data.direct_access_url, isM3U8: false, title };
    if (data.source) return { url: data.source, isM3U8: true, title };
    return null;
  } catch (error) {
    console.log('Voe extraction failed', error);
    return null;
  }
};

/**
 * Pixeldrain: public file API, https://pixeldrain.com/u/<id> -> /api/file/<id>.
 * Deleted files stay linked on the sites, so the file is checked first.
 */
export const extractPixeldrain = async (url: string): Promise<string | null> => {
  const match = url.match(/pixeldrain\.com\/(?:u|api\/file)\/([A-Za-z0-9]+)/);
  if (!match) return null;
  const file = `https://pixeldrain.com/api/file/${match[1]}`;
  const exists = await axios
    .get(`${file}/info`, { timeout: 10000 })
    .then(() => true, () => false);
  return exists ? file : null;
};

/** Mega: the file comes encrypted, see src-tauri/src/net/mega.rs */
export const extractMega = async (link: string): Promise<IVideo> => ({
  ...(await invoke<{ url: string; title: string }>('mega_file', { link })),
  isM3U8: false,
});

/** Dean Edwards' "packer": eval(function(p,a,c,k,e,d){...}('...',a,c,'...'.split('|'))) */
export const unpackJs = (html: string): string | null => {
  const match = html.match(
    /eval\(function\(p,a,c,k,e,d\)\{.*?\}\('(.*)',(\d+),(\d+),'(.*?)'\.split\('\|'\)/s,
  );
  if (!match) return null;

  let packed = match[1];
  const base = Number(match[2]);
  let count = Number(match[3]);
  const words = match[4].split('|');

  const encode = (n: number): string =>
    (n < base ? '' : encode(Math.floor(n / base))) +
    (n % base > 35
      ? String.fromCharCode((n % base) + 29)
      : (n % base).toString(36));

  while (count--)
    if (words[count])
      packed = packed.replace(
        new RegExp(`\\b${encode(count)}\\b`, 'g'),
        words[count],
      );
  return packed;
};

/**
 * Players with the file in the page, plain or inside a packed script:
 * Uqload and YourUpload. Uqload's files must be requested
 * without the app's Referer (src-tauri/src/net/rules.rs).
 */
export const extractPlayerPage = async (
  embedUrl: string,
): Promise<{ url: string; isM3U8: boolean } | null> => {
  try {
    const { data: html } = await axios.get(embedUrl, {
      timeout: 20000,
      responseType: 'text',
    });
    const script = unpackJs(String(html)) ?? String(html);
    const url = script.match(
      /https?:\/\/[^"'\s]+\.(?:m3u8|mp4)(?:\?[^"'\s]*)?/i,
    )?.[0];
    return url ? { url, isM3U8: /\.m3u8/i.test(url) } : null;
  } catch (error) {
    console.log(error);
    return null;
  }
};

/**
 * Doodstream (dood.*, d0o0d.com, ds2play.com, playmogo.com... it changes
 * domains often): the embed page has a /pass_md5/<...>/<token> path that
 * returns the base of the video url; the final url is that base, 10
 * random characters and the token. The file is only served with the
 * current domain as Referer.
 */
export const extractDoodstream = async (
  embedUrl: string,
): Promise<IVideo | null> => {
  const response = await axios.get(embedUrl, {
    timeout: 20000,
    responseType: 'text',
  });
  // the embed redirects to the current domain: pass_md5 lives there
  const finalUrl: string =
    response.request?.responseURL ??
    response.request?.res?.responseUrl ??
    embedUrl;
  const origin = new URL(finalUrl).origin;

  const passPath = String(response.data).match(/\/pass_md5\/[^'"\s]+/)?.[0];
  if (!passPath) return null;
  const token = passPath.split('/').pop();

  const { data: base } = await axios.get(`${origin}${passPath}`, {
    timeout: 20000,
    responseType: 'text',
  });
  if (!/^https?:\/\//.test(String(base))) return null;

  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const random = Array.from(
    { length: 10 },
    () => chars[Math.floor(Math.random() * chars.length)],
  ).join('');
  return {
    url: `${String(base).trim()}${random}?token=${token}&expiry=${Date.now()}`,
    isM3U8: false,
    title: titleOf(String(response.data)),
    headers: { Referer: `${origin}/` },
  };
};

/** embed url of a Doodstream mirror */
export const isDoodstream = (url: string) =>
  /\/\/(?:[a-z0-9-]+\.)*(?:d[o0]+d[a-z0-9]*|dood[a-z]*|ds2play|ds2video|playmogo|my3cloud|doply|vidply|dooood)\.[a-z]+\//i.test(
    url,
  );
