// its table is only reached through the network
jest.mock('../modules/akuseAccount', () => ({ listEntry: () => null }));

import { isSameAnime, quote, toRow, toSql, type AV1Media } from '../../scripts/animeav1-catalog';
import { isOwnAnime, searchWords, toMedia } from '../modules/ownCatalog';

const media: AV1Media = {
  id: 159,
  title: "L'Ánime: 2nd",
  slug: 'l-anime',
  aka: { 'en-us': 'The Anime', 'ja-jp': '葬送' },
  synopsis: "it's '); drop table anime; --",
  categoryId: 1,
  genres: [{ malId: 2 }, { malId: 27 }],
  status: 0,
  runtime: null,
  startDate: '2023-09-29',
  mature: false,
  malId: 5,
  episodes: 28,
};

test('an anime becomes a row, and the row an AniList-like media', () => {
  const row = toRow(media);
  expect(row).toMatchObject({
    id: 1000000159,
    search: 'l anime 2nd the anime',
    season: 'SUMMER',
    genres: ['Adventure'],
    status: 'FINISHED',
  });
  expect(searchWords("l'ánime")).toEqual(['l', 'anime']);
  expect(searchWords('%_,()')).toEqual([]);

  const result = toMedia({ ...row, banner: null });
  expect(isOwnAnime(result.id)).toBe(true);
  expect(isOwnAnime(154587)).toBe(false);
  expect(result.startDate).toEqual({ year: 2023, month: 9, day: 29 });
  expect(result.relations).toEqual({ edges: [] });
});

test('text from the site cannot leave its SQL string', () => {
  expect(quote("a'b\0")).toBe("'a''b'");
  const sql = toSql([toRow(media)], new Map([[1, 20]]));
  // outside the quoted strings there is only our own SQL
  expect(sql.replace(/'(?:[^']|'')*'/g, "''")).not.toContain('drop table');
  expect(sql).toContain("unnest('{1000000001}'::integer[], '{20}'::integer[])");
});

test('same title and about the same year is the same anime', () => {
  const other = { id: 1, title: { romaji: 'The Anime' }, startDate: { year: 2024 } };
  expect(isSameAnime(media, other)).toBe(true);
  expect(isSameAnime(media, { ...other, startDate: { year: 1999 } })).toBe(false);
  expect(isSameAnime(media, { ...other, title: { native: '葬送' } })).toBe(true);
  expect(isSameAnime(media, { ...other, title: { romaji: 'Other' } })).toBe(false);
});
