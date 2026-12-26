import { useState } from 'react';
import { Link } from 'react-router-dom';

import { t } from '../../../modules/i18n';
import { getTitle } from '../../../modules/utils';
import { ListAnimeData } from '../../../types/anilistAPITypes';
import AnimeEntry from '../AnimeEntry';
import Dialog from './Dialog';

/** chooses a favourite from the viewer's library */
const FavouriteModal: React.FC<{
  /** undefined: still loading */
  library?: ListAnimeData[];
  failed: boolean;
  favourites: number[];
  onChoose: (mediaId: number) => void;
  onClose: () => void;
}> = ({ library, failed, favourites, onChoose, onClose }) => {
  const [title, setTitle] = useState('');
  const words = title.trim().toLowerCase();
  const options = library?.filter(
    ({ media }) =>
      !favourites.includes(media.id!) && getTitle(media).toLowerCase().includes(words),
  );

  return (
    <Dialog title={t('Choose a favourite')} onClose={onClose} wide>
      <label className="field">
        <span>{t('Find in your list')}</span>
        <input
          type="search"
          className="input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      {!options && !failed ? (
        <div className="covers">
          {Array.from({ length: 6 }, (_, index) => (
            <AnimeEntry key={index} />
          ))}
        </div>
      ) : options?.length ? (
        <div className="covers">
          {options.map(({ media }) => (
            <button
              key={media.id}
              type="button"
              className="card"
              onClick={() => onChoose(media.id!)}
            >
              <span className="picture">
                <img
                  src={media.coverImage?.large}
                  alt=""
                  width={230}
                  height={322}
                  loading="lazy"
                />
              </span>
              <span className="title">{getTitle(media)}</span>
            </button>
          ))}
        </div>
      ) : (
        <p>
          {t(
            !options
              ? 'Your list could not be loaded'
              : words
              ? 'Nothing in your list is called that'
              : 'What you watch or add to your list appears here to choose from.',
          )}
        </p>
      )}
      <p>
        {t('You can also add any anime from its page, with the heart.')}{' '}
        <Link className="link" to="/catalog">
          {t('Go to the catalog')}
        </Link>
      </p>
    </Dialog>
  );
};

export default FavouriteModal;
