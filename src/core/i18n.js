// Thin wrapper over browser.i18n. Called at use time, never at import time, so tests can install a fake first.

/** Localized message for `key`; a missing key returns the key itself, so the gap shows instead of a blank. */
export function t(key, substitutions) {
  return globalThis.browser.i18n.getMessage(key, substitutions) || key;
}

/** The Firefox UI language, e.g. "zh-TW" or "en-US". */
export const uiLanguage = () => globalThis.browser.i18n.getUILanguage();
