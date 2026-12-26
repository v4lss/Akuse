import { t } from '../../modules/i18n';
import { ListAnimeData } from '../../types/anilistAPITypes';
import AnimeEntry from './AnimeEntry';
import Row from './Row';

interface SectionProps {
  title: string;
  /** controls next to the title */
  aside?: React.ReactNode;
  children: React.ReactNode;
}

export const Section: React.FC<SectionProps> = ({ title, aside, children }) => (
  <section className="section">
    <header>
      <h2>{title}</h2>
      {aside}
    </header>
    {children}
  </section>
);

/** a row of covers; without `animeData` they are still on their way */
const AnimeSection: React.FC<{
  title: string;
  animeData?: ListAnimeData[];
  /** it could not be loaded: this asks for it again */
  onRetry?: () => void;
  aside?: React.ReactNode;
}> = ({ title, animeData, onRetry, aside }) => {
  if (animeData?.length === 0 && !aside) return null;

  return (
    <Section title={title} aside={aside}>
      {onRetry ? (
        <p className="not-loaded">
          {t('This could not be loaded.')}{' '}
          <button type="button" className="link" onClick={onRetry}>
            {t('Try again')}
          </button>
        </p>
      ) : (
        <Row>
          {animeData
            ? animeData.map((anime) => (
                <AnimeEntry key={anime.media.id} listAnimeData={anime} />
              ))
            : Array.from({ length: 12 }, (_, index) => <AnimeEntry key={index} />)}
        </Row>
      )}
    </Section>
  );
};

export default AnimeSection;
