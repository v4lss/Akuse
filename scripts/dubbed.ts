// Writes src/constants/dubbed.json: the AniList ids of the anime dubbed in
// Latin Spanish, for the language filter of the catalog. AniList does not know
// which ones are dubbed, and it can be asked for a list of ids.
//
// The titles come from the list that akuse itself downloads every 3 days
// (latinoCatalog.ts), read from its settings. The adult ones are checked one by
// one on LatinoHentai, which says that nearly all of its anime are dubbed.
// Run it before publishing a version; it takes about 20 minutes.
//
// usage: npm run dubbed [-- <config.json of akuse>]
import Module from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// the app's own code, without the parts that only exist inside of it
const STUBS: Record<string, any> = {
  'electron-store': class {
    get() {}

    set() {}
  },
  '@tauri-apps/api/core': {
    invoke: async () => {
      throw new Error('only in the app');
    },
  },
  '../../tauri/http': {
    browserFetch: fetch,
    proxify: (url: string) => url,
    refererOf: () => undefined,
  },
};
const { _load: load } = Module as any;
(Module as any)._load = (name: string, ...rest: any[]) =>
  STUBS[name] ?? load(name, ...rest);

const { anilist, each } = require('./animeav1-catalog');
const { normalizeTitle } = require('../src/modules/latinoCatalog');
const LatinoHentaiAPI =
  require('../src/modules/providers/latinohentai').default;
require('axios').default.defaults.headers.common['User-Agent'] =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const ROOT = join(__dirname, '..');
const OUT = join(ROOT, 'src', 'constants', 'dubbed.json');
const CACHE = join(ROOT, 'node_modules', '.cache');
const CONFIG =
  process.argv[2] ??
  join(process.env.APPDATA ?? '', 'com.v4lss.akuse', 'config.json');
const FIRST_YEAR = 1960;

interface Anime {
  id: number;
  isAdult: boolean;
  titles: string[];
}

/** what was already done, so that a run that is cut goes on where it was */
const cached = <T>(name: string): { value: Record<string, T>; save: () => void } => {
  const file = join(CACHE, name);
  const value = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  return { value, save: () => writeFileSync(file, JSON.stringify(value)) };
};

/** every Japanese anime of AniList, year by year: it stops at 5000 results */
const readAniList = async (): Promise<Anime[]> => {
  const years = cached<Anime[]>('anilist-titles.json');
  const last = new Date().getFullYear() + 1;
  for (let year = FIRST_YEAR; year <= last; year++) {
    // the past does not change
    if (years.value[year] && year < last - 2) continue;
    const found: Anime[] = [];
    for (let page = 1, more = true; more; page++) {
      const { Page } = await anilist(
        `query ($page: Int, $from: FuzzyDateInt, $to: FuzzyDateInt) {
          Page(page: $page, perPage: 50) {
            pageInfo { hasNextPage }
            media(type: ANIME, countryOfOrigin: "JP", startDate_greater: $from, startDate_lesser: $to, sort: ID) {
              id isAdult title { romaji english } synonyms
            }
          }
        }`,
        // 20250000 is "some day of 2025"
        { page, from: year * 10000 - 1, to: (year + 1) * 10000 },
      );
      for (const { id, isAdult, title, synonyms } of Page.media)
        found.push({
          id,
          isAdult,
          titles: [title.romaji, title.english, ...synonyms].filter(Boolean),
        });
      more = Page.pageInfo.hasNextPage;
    }
    years.value[year] = found;
    years.save();
    console.log(`AniList ${year}: ${found.length}`);
  }
  return Object.values(years.value).flat();
};

const findAdult = async (anime: Anime[]): Promise<number[]> => {
  const comparable = (title: string) => normalizeTitle(title).replace(/ /g, '');
  const sitemap = await (await fetch('https://latinohentai.com/sitemap.xml')).text();
  const slugs = new Map<string, string>(
    [...sitemap.matchAll(/\/hentai\/([a-z0-9-]+)/g)].map(([, slug]) => [
      comparable(slug),
      slug,
    ]),
  );
  const onSite = anime.flatMap(({ id, titles }) => {
    const slug = titles.map((title) => slugs.get(comparable(title))).find(Boolean);
    return slug ? [{ id, slug }] : [];
  });
  console.log(`LatinoHentai: ${onSite.length} of its ${slugs.size} are on AniList`);

  const site = new LatinoHentaiAPI();
  const checked = cached<boolean>('latinohentai-dubs.json');
  await each(
    onSite.filter(({ slug }) => !checked.value[slug]),
    async ({ slug }: { slug: string }) => {
      checked.value[slug] = !!(await site.getEpisodeSource(slug, 1, true));
      checked.save();
    },
  );
  return onSite.filter(({ slug }) => checked.value[slug]).map(({ id }) => id);
};

const main = async () => {
  const titles = new Set<string>(
    JSON.parse(readFileSync(CONFIG, 'utf8')).latino_catalog?.titles,
  );
  if (titles.size < 1000) throw new Error(`no list of dubbed titles in ${CONFIG}`);

  const anime = await readAniList();
  const dubbed = anime
    .filter((entry) => entry.titles.some((title) => titles.has(normalizeTitle(title))))
    .map(({ id }) => id);
  const adult = await findAdult(anime.filter(({ isAdult }) => isAdult));
  const ids = [...new Set([...dubbed, ...adult])].sort((a, b) => a - b);
  writeFileSync(OUT, `${JSON.stringify(ids)}\n`);
  console.log(`${ids.length} dubbed anime, ${adult.length} of them adult -> ${OUT}`);
};

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
