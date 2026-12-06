// Test doubles: storage.local and fetch. No real network or browser.

/** Behaves like storage.local: missing keys are absent from the result; values are cloned both ways. */
export function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(structuredClone(initial)));
  return {
    data,
    async get(key) {
      const out = {};
      for (const k of key == null ? data.keys() : [].concat(key)) if (data.has(k)) out[k] = structuredClone(data.get(k));
      return out;
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) data.set(k, structuredClone(v));
    },
    async remove(key) {
      for (const k of [].concat(key)) data.delete(k);
    },
    /** Everything stored, serialized; for "secret never stored" checks. */
    dump: () => JSON.stringify(Object.fromEntries(data)),
  };
}

export const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export const text = (status, body, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain', ...headers } });

/** A fetch that never answers until aborted, like a dead server. */
export const hang = (call) =>
  new Promise((_, reject) => call.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));

/**
 * fetch double. handler(call) returns a Response (or a promise of one); throwing simulates a network failure.
 * call = { url: URL, path: '/bookmarks' (without /api/v1), query: {..}, method, headers, body, signal }
 */
export function fakeFetch(handler) {
  const calls = [];
  const fn = async (input, init = {}) => {
    const url = new URL(input);
    const call = {
      url,
      path: url.pathname.replace(/^.*\/api\/v1/, ''),
      query: Object.fromEntries(url.searchParams),
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : undefined,
      signal: init.signal,
    };
    calls.push(call);
    return handler(call);
  };
  fn.calls = calls;
  return fn;
}

/** Console double that records calls instead of printing. */
export function fakeConsole() {
  const lines = [];
  const rec = (level) => (...args) => lines.push({ level, args });
  return { lines, debug: rec('debug'), info: rec('info'), warn: rec('warn'), error: rec('error') };
}

export const API_KEY = 'ak2_test_SECRET_VALUE_123';
export const ADDRESS = 'https://karakeep.example.test';
