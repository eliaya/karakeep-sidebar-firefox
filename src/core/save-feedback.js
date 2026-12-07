// Wording of the notification shown after the "save current page" shortcut. Pure, so it is testable without a browser.
// Errors are matched by class name because core must not import the models that define them.

import { t } from './i18n.js';

const MAX_REASON = 80;

/**
 * @param {{url: string | null, result?: {state: 'sent', created: boolean} | {state: 'queued'}, error?: Error}} outcome
 *   url is the tab's http(s) URL, or null when the tab cannot be saved.
 * @returns {string}
 */
export function saveMessage({ url, result, error }) {
  if (!url) return t('saveCannotSave');
  if (error) {
    if (error.name === 'ConfigError') return t('saveNeedsConfig');
    if (error.name === 'UnauthorizedError') return t('saveUnauthorized');
    return t('saveFailed', String(error.message ?? error.name ?? t('saveUnknownError')).slice(0, MAX_REASON));
  }
  if (result?.state === 'queued') return t('saveQueued');
  return result?.created === false ? t('saveExists') : t('saveDone');
}
