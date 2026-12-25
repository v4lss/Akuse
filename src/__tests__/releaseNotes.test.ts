import { parseReleaseNotes } from '../modules/releaseNotes';

test('keeps what changed, as plain text, and leaves the download steps out', () => {
  expect(
    parseReleaseNotes(
      "## Download\r\n\r\n**Windows:** open `akuse.exe`\r\n\r\n## What's new\r\n\r\n- **Accounts:** see [the guide](https://x.y)\r\n- <img src=x onerror=alert(1)>Search\r\n\r\n---\r\n\r\n## Empty\r\n",
    ),
  ).toEqual([{ title: "What's new", items: ['Accounts: see the guide', 'Search'] }]);
  expect(parseReleaseNotes('')).toEqual([]);
  expect(parseReleaseNotes('Just a line')).toEqual([{ title: '', items: ['Just a line'] }]);
});
