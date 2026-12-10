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

/** Pixeldrain: public file API, https://pixeldrain.com/u/<id> -> /api/file/<id> */
export const extractPixeldrain = (url: string): string | null => {
  const match = url.match(/pixeldrain\.com\/(?:u|api\/file)\/([A-Za-z0-9]+)/);
  return match ? `https://pixeldrain.com/api/file/${match[1]}` : null;
};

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
 * Uqload: the embed page has a packed jwplayer setup with an HLS
 * (or mp4) url. Its files must be requested without the app's
 * Referer (removed in main.ts).
 */
export const extractUqload = async (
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
 * random characters and the token. Returns a direct mp4 url, or null.
 */
export const extractDoodstream = async (
  embedUrl: string,
): Promise<string | null> => {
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
  return `${String(base).trim()}${random}?token=${token}&expiry=${Date.now()}`;
};

/** embed url of a Doodstream mirror */
export const isDoodstream = (url: string) =>
  /\/\/(?:[a-z0-9-]+\.)*(?:d[o0]+d[a-z0-9]*|dood[a-z]*|ds2play|ds2video|playmogo|doply|vidply|dooood)\.[a-z]+\//i.test(
    url,
  );
