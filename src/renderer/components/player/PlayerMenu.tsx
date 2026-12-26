import { RefObject, useEffect, useState } from 'react';

import { t } from '../../../modules/i18n';
import { qualityOf } from '../../../modules/providers/servers';
import Choice from '../Choice';
import type { Quality } from './usePlayback';

const SPEEDS = ['0.75', '1', '1.25', '1.5', '2'];

const PlayerMenu: React.FC<{
  videoRef: RefObject<HTMLVideoElement>;
  getQualities: () => Promise<Quality[]>;
}> = ({ videoRef, getQualities }) => {
  const video = videoRef.current!;
  const [quality, setQuality] = useState(() =>
    qualityOf(video.videoWidth, video.videoHeight),
  );
  const [qualities, setQualities] = useState<Quality[]>();
  const [speed, setSpeed] = useState(String(video.playbackRate));

  useEffect(() => {
    let alive = true;
    getQualities().then((found) => alive && setQualities(found));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="player-panel player-menu glass">
      <div className="field">
        <span>{t('Quality')}</span>
        {qualities && qualities.length > 1 ? (
          <Choice
            label={t('Quality')}
            value={String(quality)}
            options={qualities.map(({ height }) => ({
              label: `${height}p`,
              value: String(height),
            }))}
            onChange={(value) => {
              const height = Number(value);
              setQuality(height);
              qualities.find((option) => option.height === height)!.choose();
            }}
          />
        ) : (
          <p>
            {!!quality && `${quality}p. `}
            {t(
              qualities
                ? 'This source offers only this quality'
                : 'Looking for others...',
            )}
          </p>
        )}
      </div>
      <div className="field">
        <span>{t('Speed')}</span>
        <Choice
          label={t('Speed')}
          value={speed}
          options={SPEEDS.map((value) => ({ label: `${value}×`, value }))}
          onChange={(value) => {
            setSpeed(value);
            video.playbackRate = Number(value);
            // the next episode keeps it
            video.defaultPlaybackRate = Number(value);
          }}
        />
      </div>
      {document.pictureInPictureEnabled && (
        <button
          type="button"
          className="button"
          onClick={() =>
            document.pictureInPictureElement
              ? document.exitPictureInPicture()
              : video.requestPictureInPicture().catch(console.log)
          }
        >
          {t('Picture-in-Picture')}
        </button>
      )}
    </div>
  );
};

export default PlayerMenu;
