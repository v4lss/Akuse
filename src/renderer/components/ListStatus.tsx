import { useState } from 'react';
import toast from 'react-hot-toast';

import {
  deleteAnimeFromList,
  updateAnimeFromList,
} from '../../modules/anilist/anilistApi';
import { t } from '../../modules/i18n';
import { Media, MediaListStatus } from '../../types/anilistGraphQLTypes';
import useMarks from '../hooks/useMarks';
import Select from './Select';

export const LIST_STATUSES: { label: string; value: MediaListStatus }[] = [
  { label: t('Watching'), value: 'CURRENT' },
  { label: t('Plan to watch'), value: 'PLANNING' },
  { label: t('Completed'), value: 'COMPLETED' },
  { label: t('Paused'), value: 'PAUSED' },
  { label: t('Dropped'), value: 'DROPPED' },
  { label: t('Rewatching'), value: 'REPEATING' },
];

const SCORES = [
  { label: t('No score'), value: 0 },
  ...Array.from({ length: 10 }, (_, index) => ({
    label: t('Score: {n}', { n: 10 - index }),
    value: 10 - index,
  })),
];

/** episodes watched that a status implies; undefined: the ones it had */
const progressOf = (status: MediaListStatus, media: Media) => {
  if (status === 'COMPLETED') return media.episodes ?? undefined;
  return status === 'REPEATING' ? 0 : undefined;
};

/** where the anime is in the viewer's list, and its score */
const ListStatus: React.FC<{ media: Media }> = ({ media }) => {
  const { entry } = useMarks(media);
  // shown while it is being saved
  const [status, setStatus] = useState<{ value?: MediaListStatus }>();
  const [score, setScore] = useState<{ value: number }>();

  const report = (saved: unknown) => {
    if (!saved)
      toast.error(t('Your list could not be saved. Check your connection and try again.'));
  };

  const changeStatus = async (value?: MediaListStatus) => {
    setStatus({ value });
    report(
      value
        ? await updateAnimeFromList(media.id, value, undefined, progressOf(value, media))
        : await deleteAnimeFromList(media.id),
    );
    setStatus(undefined);
  };

  const changeScore = async (value: number) => {
    setScore({ value });
    report(await updateAnimeFromList(media.id, undefined, value * 10));
    setScore(undefined);
  };

  return (
    <>
      <Select
        ariaLabel={t('Your list')}
        options={[
          { label: t(entry ? 'Remove from my list' : 'Add to my list'), value: undefined },
          ...LIST_STATUSES,
        ]}
        selectedValue={status ? status.value : entry?.status}
        onChange={changeStatus}
      />
      {entry && (
        <Select
          ariaLabel={t('Your score')}
          options={SCORES}
          selectedValue={score ? score.value : Math.round(entry.score)}
          onChange={changeScore}
        />
      )}
    </>
  );
};

export default ListStatus;
