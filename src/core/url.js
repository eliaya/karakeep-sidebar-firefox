// URLs from the server are untrusted: only http(s) may be opened or loaded.

/** The URL as an href when it is http or https, otherwise null (javascript:, data:, garbage…). */
export function httpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Host name without a leading "www.", or '' when the URL is not http(s). */
export function hostOf(value) {
  const href = httpUrl(value);
  return href ? new URL(href).hostname.replace(/^www\./, '') : '';
}
