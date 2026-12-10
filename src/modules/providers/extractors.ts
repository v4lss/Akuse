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
