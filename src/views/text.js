// User-facing wording from the message catalog. Works on real errors and on the plain { name, status } objects
// the background page sends back, since error classes do not survive messaging.

import { t, uiLanguage } from '../core/i18n.js';

export function errorText(err) {
  switch (err?.name) {
    case 'UnauthorizedError': return t('errorUnauthorized');
    case 'RateLimitedError': return t('errorRateLimited');
    case 'ConfigError': return t('errorConfig');
    case 'NetworkError': return t('errorNetwork');
    case 'TimeoutError': return t('errorTimeout');
    case 'HttpError':
      return err.status >= 400 ? t('errorHttp', String(err.status)) : t('errorNotKarakeep');
    case 'TypeError': return t('errorInvalidUrl');
    default: return t('errorUnexpected');
  }
}

// Built on first use: the UI language is only known at run time, and the language does not change while a page is open.
let formats;
const formatters = () => formats ??= {
  short: new Intl.DateTimeFormat(uiLanguage(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  full: new Intl.DateTimeFormat(uiLanguage(), {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }),
};

/** Month, day and time in the UI language, e.g. "12/6 14:30". */
export const formatTime = (iso) => formatters().short.format(new Date(iso));
/** The same with two-digit fields and seconds, e.g. "12/06 14:30:12", for the log viewer. */
export const formatLogTime = (iso) => formatters().full.format(new Date(iso));
