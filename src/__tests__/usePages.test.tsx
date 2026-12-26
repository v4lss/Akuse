import { render, screen } from '@testing-library/react';

import usePages, { Page } from '../renderer/hooks/usePages';

/** everything the page has said, in order */
let said: string[];
beforeEach(() => {
  said = [];
});

// nothing has a size here: the end is always near and the next page is asked for
const Results = ({ pages }: { pages: (Page | Error)[] }) => {
  const { anime, empty, failed, scroller } = usePages('search', async (page) => {
    const result = pages[page - 1];
    if (result instanceof Error) throw result;
    return result;
  });
  const text = failed
    ? 'failed'
    : empty
      ? 'nothing'
      : (anime?.map(({ media }) => media.id).join() ?? '');
  said.push(text);
  return <main {...scroller}>{text}</main>;
};

const page = (more: boolean, ...ids: number[]) =>
  ({ anime: ids.map((id) => ({ media: { id } })), more }) as Page;

// a page can come with nothing to show: the Chinese ones are taken out of it
test('a page with nothing to show asks for the next one', async () => {
  render(<Results pages={[page(true), page(true, 1, 2), page(false, 3)]} />);
  await screen.findByText('1,2,3');
  expect(said).not.toContain('nothing');
});

test('there is nothing when the pages end without any', async () => {
  render(<Results pages={[page(true), page(false)]} />);
  await screen.findByText('nothing');
});

test('a page that fails with nothing shown is a failure, not an empty search', async () => {
  jest.spyOn(console, 'log').mockImplementation();
  render(<Results pages={[page(true), new Error('429')]} />);
  await screen.findByText('failed');
  expect(said).not.toContain('nothing');
});
