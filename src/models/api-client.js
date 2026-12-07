// Plain fetch client for the documented Karakeep REST API ({address}/api/v1, Bearer API key).
// Logs one entry per call: request id, method, path+query, status, duration, size, error class. Never headers.

export const API_PREFIX = '/api/v1';
export const DEFAULT_TIMEOUT_MS = 15000;

export class ApiError extends Error {
  constructor(message, { status = null, requestId = null } = {}) {
    super(message);
    this.name = new.target.name;
    this.status = status;
    this.requestId = requestId;
  }
}
/** Address or API key missing or invalid. */
export class ConfigError extends ApiError {}
export class HttpError extends ApiError {}
export class UnauthorizedError extends HttpError {}
export class RateLimitedError extends HttpError {
  constructor(message, { retryAfterMs = null, ...rest } = {}) {
    super(message, rest);
    this.retryAfterMs = retryAfterMs;
  }
}
export class NetworkError extends ApiError {}
export class TimeoutError extends ApiError {}

/** Worth retrying later: offline, timed out, rate limited or a server error. */
export const isTransient = (err) =>
  err instanceof NetworkError || err instanceof TimeoutError || err instanceof RateLimitedError ||
  (err instanceof HttpError && err.status >= 500);

/**
 * Returns `scheme://host[:port][/subpath]` without trailing slashes, query or credentials.
 * A missing scheme is rejected, not guessed: guessing http:// would send the API key in clear text,
 * and guessing https:// breaks plain-http LAN servers.
 */
export function normalizeAddress(input) {
  const text = String(input ?? '').trim();
  if (!/^https?:\/\//i.test(text)) throw new ConfigError('Server address must start with http:// or https://');
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new ConfigError('Server address is not a valid URL');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** Retry-After as milliseconds, or null. Seconds or an HTTP date. */
export function parseRetryAfter(value, now = Date.now()) {
  if (!value) return null;
  if (/^\d+$/.test(value.trim())) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

/**
 * @param {{getConfig: () => Promise<{address: string, apiKey: string}>, fetch?: typeof fetch,
 *   logger?: ReturnType<import('../core/logger.js').createLogger>, timeoutMs?: number}} deps
 */
export function createApiClient({ getConfig, fetch: fetchFn = (...args) => globalThis.fetch(...args), logger, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  /**
   * @param {string} method
   * @param {string} path e.g. '/bookmarks'
   * @param {{query?: Record<string, unknown>, body?: unknown}} [options] null/undefined/'' query values are dropped.
   * @returns {Promise<{status: number, data: any}>}
   */
  async function request(method, path, { query, body } = {}) {
    const requestId = crypto.randomUUID().slice(0, 8);
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query ?? {})) if (v != null && v !== '') params.set(k, String(v));
    const pathAndQuery = params.size ? `${path}?${params}` : path;
    const started = performance.now();
    let status = null;
    let size = null;
    let error = null;
    try {
      const { address, apiKey } = await getConfig();
      if (!address || !apiKey) throw new ConfigError('Server address and API key are not set', { requestId });
      const url = normalizeAddress(address) + API_PREFIX + pathAndQuery;
      const headers = { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let res;
      let text;
      try {
        // no-store: with Firefox's "Work Offline" the HTTP cache would answer with stale lists that look online.
        // The model keeps its own offline cache.
        res = await fetchFn(url, {
          method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal, cache: 'no-store',
        });
        text = await res.text();
      } catch (err) {
        if (controller.signal.aborted) throw new TimeoutError(`No response within ${timeoutMs} ms`, { requestId });
        throw new NetworkError(err?.message || 'Network request failed', { requestId });
      } finally {
        clearTimeout(timer);
      }
      status = res.status;
      size = new TextEncoder().encode(text).length;

      // 401 bodies are text/plain; only parse JSON when the server says it is JSON.
      let data = text || null;
      if (/json/i.test(res.headers.get('content-type') ?? '')) {
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = undefined;
        }
      }
      const meta = { status, requestId };
      if (status === 401) throw new UnauthorizedError('API key was rejected (401)', meta);
      if (status === 429) {
        // Karakeep does not expose Retry-After through CORS, so this is usually null; callers use default backoff.
        throw new RateLimitedError('Rate limited (429)', { ...meta, retryAfterMs: parseRetryAfter(res.headers.get('retry-after')) });
      }
      if (!res.ok) throw new HttpError(data?.message || `HTTP ${status}`, meta);
      if (data === undefined || typeof data === 'string') {
        throw new HttpError('Server did not return JSON; check the server address', meta);
      }
      return { status, data };
    } catch (err) {
      error = err;
      throw err;
    } finally {
      logger?.[error ? 'warn' : 'info']('api.request', {
        requestId, method, path: pathAndQuery, status, durationMs: Math.round(performance.now() - started), size,
        error: error?.name ?? null,
      });
    }
  }

  return { request };
}
