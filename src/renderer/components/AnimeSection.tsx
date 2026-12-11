import './styles/AnimeSection.css';

import { useRef } from 'react';

import { ListAnimeData } from '../../types/anilistAPITypes';
import AnimeEntry from './AnimeEntry';
import RowArrows from './RowArrows';

interface AnimeSectionProps {
  title: string;
  animeData?: ListAnimeData[];
}

const AnimeSection: React.FC<AnimeSectionProps> = ({ title, animeData }) => {
  const animeListWrapperRef = useRef<HTMLDivElement>(null);

  if (animeData?.length === 0) return null;

  return (
    <section
      id={`${title.toLowerCase().replace(' ', '-')}-section`}
    >
      <h1>{title}</h1>
      <div className="row-frame">
      <RowArrows wrapperRef={animeListWrapperRef} itemCount={animeData?.length ?? 0} />
      <div className="anime-list-wrapper" ref={animeListWrapperRef}>
        <div className="anime-list">
          {(animeData ?? Array(20).fill(undefined)).map(
            (listAnimeData, index) => (
              <AnimeEntry key={index} listAnimeData={listAnimeData} />
            ),
          )}
        </div>
      </div>
      </div>
    </section>
  );
};

export default AnimeSection;
