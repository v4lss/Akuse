/*
    Some anime are difficult to pull automatically, so the
    correct titles for those (I hope rare) exceptions are written here.

    "AnimeId": { title: '`AnimeCustomTitle`', index: 0 } // problem faced

    where title is the anime title and index the element to take
*/

type AnimeCustomTitles = {
  [languageCode: string]: {
    [animeId: string]: {
      title: string;
      index: number;
    };
  };
};

export const animeCustomTitles: AnimeCustomTitles = {
  LATINO: {},
  ANIMEAV1_SUB: {},
};
