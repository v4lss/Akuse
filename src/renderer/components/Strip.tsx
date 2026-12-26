import { t } from '../../modules/i18n';

/** one cell per episode, filled when watched; a single bar when they are too many */
const Strip: React.FC<{ watched: number; total?: number | null }> = ({
  watched,
  total,
}) => {
  if (!watched || !total) return null;
  const done = Math.min(watched, total);
  return (
    <span
      className={`strip ${total > 26 ? 'long' : ''}`}
      style={{ '--done': done, '--total': total } as React.CSSProperties}
      role="img"
      aria-label={t('{n} of {total} episodes watched', { n: done, total })}
    />
  );
};

export default Strip;
