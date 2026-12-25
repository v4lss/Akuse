export interface NotesSection {
  title: string;
  items: string[];
}

/**
 * Sections of a GitHub release's notes (Markdown) as plain text.
 * How to download it is left out: the app installs it by itself.
 */
export const parseReleaseNotes = (markdown: string): NotesSection[] => {
  const sections: NotesSection[] = [{ title: '', items: [] }];
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) sections.push({ title: plain(heading[1]), items: [] });
    else if (line && !/^([-*_])\1{2,}$/.test(line))
      sections[sections.length - 1].items.push(
        plain(line.replace(/^(?:[-*+]|\d+\.)\s+/, '')),
      );
  }
  return sections.filter(
    ({ title, items }) =>
      items.length && !/^(download|descarga|install|instala)/i.test(title),
  );
};

const plain = (text: string) =>
  text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*|__|`/g, '')
    .trim();
