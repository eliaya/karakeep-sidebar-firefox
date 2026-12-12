import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createApiClient, normalizeAddress, isTransient, ConfigError, HttpError, UnauthorizedError,
  RateLimitedError, NetworkError, TimeoutError,
} from '../src/models/api-client.js';
import { createStore } from '../src/core/store.js';
import { createLogger } from '../src/core/logger.js';
import { fakeStorage, fakeFetch, fakeConsole, json, text, hang, API_KEY, ADDRESS } from './helpers.js';

const setup = (handler, { address = ADDRESS, apiKey = API_KEY, timeoutMs } = {}) => {
  const backend = fakeStorage();
  const logger = createLogger({ store: createStore(backend), console: fakeConsole(), level: 'debug' });
  const fetch = fakeFetch(handler);
  const api = createApiClient({ getConfig: async () => ({ address, apiKey }), fetch, logger, timeoutMs });
  return { api, fetch, logger, backend };
};

test('normalizeAddress strips trailing slashes, query and credentials, keeps subpaths and ports', () => {
  assert.equal(normalizeAddress('https://kk.example.com/'), 'https://kk.example.com');
  assert.equal(normalizeAddress('  https://kk.example.com///  '), 'https://kk.example.com');
  assert.equal(normalizeAddress('http://192.168.1.10:3000/'), 'http://192.168.1.10:3000');
  assert.equal(normalizeAddress('https://example.com/karakeep//?x=1#h'), 'https://example.com/karakeep');
  assert.equal(normalizeAddress('HTTPS://User:pw@KK.Example.com'), 'https://kk.example.com');
});

test('normalizeAddress rejects a missing or non-http scheme instead of guessing', () => {
  for (const bad of ['kk.example.com', '192.168.1.10:3000', 'ftp://kk.example.com', '', null, 'https://']) {
    assert.throws(() => normalizeAddress(bad), ConfigError, String(bad));
  }
});

test('request builds /api/v1 URL with Bearer auth, drops empty query values, returns status and data', async () => {
  const { api, fetch } = setup(() => json(200, { ok: true }));
  const res = await api.request('GET', '/bookmarks', { query: { limit: 20, cursor: null, archived: false, q: '' } });
  assert.deepEqual(res, { status: 200, data: { ok: true } });
  const [call] = fetch.calls;
  assert.equal(call.url.href, `${ADDRESS}/api/v1/bookmarks?limit=20&archived=false`);
  assert.equal(call.headers.Authorization, `Bearer ${API_KEY}`);
});

test('request bypasses the HTTP cache, so offline mode cannot serve a stale list as fresh', async () => {
  const { api, fetch } = setup(() => json(200, {}));
  await api.request('GET', '/bookmarks');
  assert.equal(fetch.calls[0].cache, 'no-store');
});

test('a 204 with no body and no content-type resolves to { status: 204, data: null }', async () => {
  const { api, fetch } = setup(() => new Response(null, { status: 204 }));
  assert.deepEqual(await api.request('DELETE', '/bookmarks/b1'), { status: 204, data: null });
  assert.equal(fetch.calls[0].method, 'DELETE');
});

test('401 with a text/plain body is UnauthorizedError, not a parse error', async () => {
  const { api } = setup(() => text(401, 'Unauthorized'));
  await assert.rejects(api.request('GET', '/users/me'), (e) => e instanceof UnauthorizedError && e.status === 401);
});

test('429 is RateLimitedError with retryAfterMs when the header is readable, null otherwise', async () => {
  const withHeader = setup(() => json(429, { code: 'x', message: 'slow down' }, { 'retry-after': '7' }));
  await assert.rejects(withHeader.api.request('GET', '/bookmarks'), (e) => e instanceof RateLimitedError && e.retryAfterMs === 7000);
  const without = setup(() => json(429, {}));
  await assert.rejects(without.api.request('GET', '/bookmarks'), (e) => e instanceof RateLimitedError && e.retryAfterMs === null);
});

test('400 is HttpError carrying the server message; 5xx is transient, 400 is not', async () => {
  const { api } = setup(() => json(400, { code: 'bad', message: 'Invalid url' }));
  const err = await api.request('POST', '/bookmarks', { body: {} }).catch((e) => e);
  assert.ok(err instanceof HttpError && !(err instanceof UnauthorizedError));
  assert.equal(err.message, 'Invalid url');
  assert.equal(isTransient(err), false);
  const err5 = await setup(() => text(502, 'Bad Gateway')).api.request('GET', '/x').catch((e) => e);
  assert.ok(err5 instanceof HttpError && err5.status === 502 && isTransient(err5));
});

test('fetch rejection is NetworkError; no answer within the timeout is TimeoutError', async () => {
  const net = setup(() => { throw new TypeError('NetworkError when attempting to fetch resource.'); });
  await assert.rejects(net.api.request('GET', '/bookmarks'), NetworkError);
  const slow = setup(hang, { timeoutMs: 10 });
  await assert.rejects(slow.api.request('GET', '/bookmarks'), TimeoutError);
});

test('missing settings or a non-JSON 200 (wrong address) are reported, not returned', async () => {
  await assert.rejects(setup(() => json(200, {}), { apiKey: '' }).api.request('GET', '/users/me'), ConfigError);
  await assert.rejects(setup(() => text(200, '<html>login</html>')).api.request('GET', '/users/me'), HttpError);
});

test('each call is logged with id, method, path+query, status, duration, size, error class and no secrets', async () => {
  const { api, logger, backend } = setup(() => json(200, { a: 1 }));
  await api.request('GET', '/bookmarks/search', { query: { q: 'rust' } });
  await setup(() => text(401, 'Unauthorized')).api.request('GET', '/users/me').catch(() => {});
  const [entry] = await logger.query();
  assert.equal(entry.event, 'api.request');
  assert.deepEqual(Object.keys(entry.data).sort(), ['durationMs', 'error', 'method', 'path', 'requestId', 'size', 'status']);
  assert.equal(entry.data.path, '/bookmarks/search?q=rust');
  assert.equal(entry.data.status, 200);
  assert.equal(entry.data.size, 7);
  assert.equal(entry.data.error, null);
  assert.ok(!backend.dump().includes(API_KEY));
});
