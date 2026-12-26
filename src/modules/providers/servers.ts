import type { ISource, IVideo } from '@consumet/extensions';

import { browserFetch, proxify, refererOf } from '../../tauri/http';
import {
  extractDoodstream,
  extractMega,
  extractMp4Upload,
  extractPixeldrain,
  extractPlayerPage,
  extractVoe,
  isDoodstream,
} from './extractors';

/**
 * Picks the video server of an episode: every server the app can play is
 * tested at once by downloading a bit of the video, and the best picture that
 * plays without stopping is used. The others are kept, for when it stalls
 * while watching and to change the quality.
 */

/** a video, or the embed page of a server */
export type Server = IVideo | string;

export type TestedVideo = IVideo & {
  margin: number;
  /** 1080, 720...; 0 when the start of the file does not say it */
  height: number;
};

export interface EpisodeSource extends ISource {
  sources: TestedVideo[];
  /** how many times faster than the episode needs it was in the test */
  margin: number;
  /** the other servers of the episode, best first */
  more: () => Promise<TestedVideo[]>;
}

const SAMPLE = 256 * 1024;
const TEST_TIMEOUT = 5000;
// how long to wait for a better one once some server works
const GRACE = 3000;
/** plays without stopping */
export const GOOD = 1.5;
/** with this picture there is no need to look any further */
const FULL_HD = 1080;
// the hosts limit each video to little more than it needs, so what counts is
// the speed against the size. shortcut: files are taken as 24 minutes long,
// movies look heavier than they are and only wait for more servers
const EPISODE_SECONDS = 24 * 60;
const USUAL_RATE = 250 * 1024;

/** usual name of a picture size: movies are shorter, old series narrower */
export const qualityOf = (width: number, height: number): number => {
  const lines = Math.max((width * 9) / 16, height);
  return [2160, 1440, 1080, 720, 480].find((p) => lines >= p * 0.9) ?? Math.round(lines);
};

/** sorts first the best picture among those that play well, then the fastest */
export const byQuality = (a: TestedVideo, b: TestedVideo): number => {
  const [goodA, goodB] = [a.margin >= GOOD, b.margin >= GOOD];
  if (goodA !== goodB) return goodA ? -1 : 1;
  return (goodA ? b.height - a.height : 0) || b.margin - a.margin;
};

/** picture size from the start of an mp4 (its "tkhd" boxes; audio has none) */
export const mp4Quality = (bytes: Uint8Array): number => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let i = 0; i + 100 <= bytes.length; i++) {
    if (view.getUint32(i) !== 0x746b6864) continue;
    const size = i + (bytes[i + 4] === 1 ? 92 : 80);
    const [width, height] = [view.getUint16(size), view.getUint16(size + 4)];
    if (width && height) return qualityOf(width, height);
  }
  return 0;
};

type Extract = (url: string) => Promise<IVideo | null>;

const file =
  (extract: (url: string) => Promise<string | null>): Extract =>
  async (page) => {
    const url = await extract(page);
    return url ? { url, isM3U8: false } : null;
  };

// in order of preference, for when they are not tested
const HOSTS: [(url: string) => boolean, Extract][] = [
  // some sites list broken "embed-undef" links
  [(url) => /mp4upload\.com/.test(url) && !url.includes('undef'), file(extractMp4Upload)],
  [(url) => /pixeldrain\.com/.test(url), file(extractPixeldrain)],
  [(url) => /\/\/mega\.nz\//.test(url), extractMega],
  [(url) => /\/\/voe\.sx\//.test(url), extractVoe],
  [isDoodstream, extractDoodstream],
  [(url) => /uqload\./.test(url), extractPlayerPage],
  [
    (url) => /\/\/www\.yourupload\.com\//.test(url),
    async (url) => {
      const video = await extractPlayerPage(url);
      return video && { ...video, headers: { Referer: 'https://www.yourupload.com/' } };
    },
  ],
];

const hostOf = (server: Server) =>
  typeof server === 'string' ? HOSTS.findIndex(([matches]) => matches(server)) : 0;

/** the video of a server; null if it does not work or its host is unknown */
export const resolve = async (server: Server): Promise<IVideo | null> => {
  const video =
    typeof server === 'string'
      ? await HOSTS[hostOf(server)]?.[1](server).catch(() => null)
      : server;
  return video ? { quality: 'default', ...video } : null;
};

/** first part of a file, through the same proxy the player uses */
const get = (video: IVideo, url: string, signal: AbortSignal, range?: string) =>
  browserFetch(proxify(url, refererOf(video.headers as any)), {
    signal,
    headers: range ? { Range: range } : undefined,
  }).then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  });

/** first segment of the best quality, and how many seconds it lasts */
export const firstSegment = async (
  url: string,
  read: (url: string) => Promise<string>,
): Promise<{ url: string; seconds: number; height: number }> => {
  const lines = (await read(url)).split(/\r?\n/).filter(Boolean);
  let best = -1;
  let variant = '';
  let height = 0;
  lines.forEach((line, index) => {
    if (!line.startsWith('#EXT-X-STREAM-INF')) return;
    const bandwidth = Number(line.match(/[:,]BANDWIDTH=(\d+)/)?.[1] ?? 0);
    if (bandwidth <= best) return;
    [best, variant] = [bandwidth, lines[index + 1]];
    const size = line.match(/RESOLUTION=(\d+)x(\d+)/);
    height = size ? qualityOf(Number(size[1]), Number(size[2])) : 0;
  });
  if (variant)
    return { ...(await firstSegment(new URL(variant, url).href, read)), height };
  const segment = lines.findIndex((line) => !line.startsWith('#'));
  if (segment === -1) throw new Error('empty playlist');
  const length = lines
    .slice(0, segment)
    .join('\n')
    .match(/#EXTINF:([\d.]+)/)?.[1];
  return { url: new URL(lines[segment], url).href, seconds: Number(length) || 6, height };
};

type Test = Pick<TestedVideo, 'margin' | 'height'>;

/** margin 0 when it does not work */
const measure = async (video: IVideo): Promise<Test> => {
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), TEST_TIMEOUT);
  const sample = new Uint8Array(SAMPLE);
  let quality = 0;
  let bytes = 0;
  let start = 0;
  let first = 0;
  let asked = 0;
  let needed = USUAL_RATE;
  try {
    const { url, seconds, height } = video.isM3U8
      ? await firstSegment(video.url, async (playlist) =>
          (await get(video, playlist, abort.signal)).text(),
        )
      : { url: video.url, seconds: EPISODE_SECONDS, height: 0 };
    quality = height;
    asked = performance.now();
    const response = await get(video, url, abort.signal, `bytes=0-${SAMPLE - 1}`);
    const { headers } = response;
    // an error page instead of the video
    if (/text\/html/.test(headers.get('content-type') ?? ''))
      return { margin: 0, height: 0 };
    const size = Number(
      headers.get('content-range')?.split('/')[1] ??
        headers.get('content-length'),
    );
    if (size) needed = size / seconds;

    const reader = response.body!.getReader();
    while (first + bytes < SAMPLE) {
      const { done, value } = await reader.read();
      if (done) break;
      sample.set(value.subarray(0, SAMPLE - first - bytes), first + bytes);
      // counted from the first bytes: the wait for them is not the speed
      if (start) bytes += value.length;
      else [start, first] = [performance.now(), value.length];
    }
  } catch {
    // too slow: what arrived in that time is still its speed
  } finally {
    clearTimeout(timeout);
    abort.abort();
  }
  if (!start) return { margin: 0, height: 0 };
  // it all came at once: there is only the wait to go by
  if (!bytes) [bytes, start] = [first, asked];
  return {
    margin: (bytes * 1000) / Math.max(performance.now() - start, 1) / needed,
    height: quality || mp4Quality(sample),
  };
};

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * @param quick only find out whether the episode can be played, without
 * downloading any video
 */
export const pickServer = async (
  servers: Server[],
  quick: boolean = false,
  test: (video: IVideo) => Promise<Test> = measure,
): Promise<EpisodeSource | null> => {
  const known = [...new Set(servers)]
    .filter((server) => hostOf(server) !== -1)
    .sort((a, b) => hostOf(a) - hostOf(b));

  if (quick) {
    for (const server of known) {
      const video = await resolve(server);
      if (video)
        return {
          sources: [{ ...video, margin: 0, height: 0 }],
          subtitles: [],
          margin: 0,
          more: async () => [],
        };
    }
    return null;
  }

  const tested: TestedVideo[] = [];
  let goodFound = () => {};
  let someWorks = () => {};
  const good = new Promise<void>((done) => (goodFound = done));
  const firstWorks = new Promise<void>((done) => (someWorks = done));
  const all = Promise.all(
    known.map(async (server) => {
      const video = await resolve(server);
      if (!video) return;
      const { margin, height } = await test(video);
      tested.push({ ...video, margin, height });
      if (margin > 0) someWorks();
      if (margin >= GOOD && height >= FULL_HD) goodFound();
    }),
  );
  await Promise.race([good, all, firstWorks.then(() => sleep(GRACE))]);

  const [best] = [...tested].sort(byQuality);
  if (!best) return null;
  return {
    sources: [best],
    subtitles: [],
    margin: best.margin,
    more: async () => {
      await all;
      return [...tested].sort(byQuality).filter((video) => video.url !== best.url);
    },
  };
};
