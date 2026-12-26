import { t } from '../../modules/i18n';

/** what a page or a section says when it has nothing to show */
const Notice: React.FC<{
  title: string;
  text?: string;
  /** asks again for what could not be loaded */
  onRetry?: () => void;
  children?: React.ReactNode;
}> = ({ title, text, onRetry, children }) => (
  <div className="notice" role="status">
    <h2>{title}</h2>
    {text && <p>{text}</p>}
    {(onRetry || children) && (
      <div className="actions">
        {onRetry && (
          <button type="button" className="button" onClick={onRetry}>
            {t('Try again')}
          </button>
        )}
        {children}
      </div>
    )}
  </div>
);

export default Notice;
