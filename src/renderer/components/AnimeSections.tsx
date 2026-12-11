import './styles/AnimeSection.css';

import {
  faArrowLeftLong,
  faArrowRightLong,
  faPersonMilitaryToPerson,
} from '@fortawesome/free-solid-svg-icons';
import { useEffect, useMemo, useRef, useState } from 'react';

import { ListAnimeData } from '../../types/anilistAPITypes';
import AnimeEntry from './AnimeEntry';
import RowArrows from './RowArrows';
import Select from './Select';

interface Option {
  label: string;
  value: ListAnimeData[];
}

interface AnimeSectionsProps {
  options: Option[];
  selectedLabel: string;
  id: string;
  onClick?: () => any;
}

const filterOptions = (options: Option[]) => {
  return options.filter((option) => option.value.length > 0);
};

const getSelectedOption = (options: Option[], selectedLabel: string) => {
  return options.find((option) => option.label === selectedLabel) || options[0];
};

const AnimeSections: React.FC<AnimeSectionsProps> = ({
  options,
  id,
  selectedLabel,
  onClick,
}) => {
  const animeListWrapperRef = useRef<HTMLDivElement>(null);

  const filteredOptions = filterOptions(options);
  const selected = useMemo(
    () => getSelectedOption(filteredOptions, selectedLabel),
    [filteredOptions, selectedLabel],
  );
  const [animeData, setAnimeData] = useState<ListAnimeData[]>(
    selected?.value || [],
  );

  useEffect(() => {
    if (selected?.value) {
      setAnimeData(selected.value);
    }
  }, [selected]);

  const handleSectionSelect = (value: ListAnimeData[]) => {
    // console.log(value);
    setAnimeData(value);
    // selectedValue = value;
  };

  return (
    <section
      id={`${id.toLowerCase().replace(' ', '-')}-section`}
    >
      <div style={{marginTop: 20}}>
        <Select
          options={filteredOptions}
          selectedValue={animeData}
          onChange={handleSectionSelect}
          className={`${id}-select`}
        />
      </div>
      <br />

      <div className="row-frame">
      <RowArrows wrapperRef={animeListWrapperRef} itemCount={animeData?.length ?? 0} />
      <div className="anime-list-wrapper" ref={animeListWrapperRef}>
        <div
          className="anime-list"
          style={{ marginRight: 25 }}
        >
          {(animeData ?? Array(20).fill(undefined)).map(
            (listAnimeData, index) => (
              <AnimeEntry
                onClick={onClick}
                key={index}
                listAnimeData={listAnimeData}
              />
            ),
          )}
        </div>
      </div>
      </div>
    </section>
  );
};

export default AnimeSections;
