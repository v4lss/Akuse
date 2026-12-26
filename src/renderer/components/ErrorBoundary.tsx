import { Component } from 'react';

import { t } from '../../modules/i18n';
import Notice from './Notice';

/** an error while drawing a page stays in that page: the rest of the app goes on */
export default class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="body-container">
        <Notice
          title={t('This page stopped working')}
          text={t('The rest of the app still works. If it happens again, restart akuse.')}
        >
          <button
            type="button"
            className="button"
            onClick={() => this.setState({ failed: false })}
          >
            {t('Try again')}
          </button>
          <button
            type="button"
            className="button quiet"
            onClick={() => window.location.reload()}
          >
            {t('Restart akuse')}
          </button>
        </Notice>
      </main>
    );
  }
}
