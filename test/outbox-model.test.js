import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OutboxModel } from '../src/models/outbox-model.js';
import { createApiClient } from '../src/models/api-client.js';
import { createStore, KEYS } from '../src/core/store.js';
import { createLogger } from '../src/core/logger.js';
import { fakeStorage, fakeFetch, fakeConsole, json, text, API_KEY, ADDRESS } from './helpers.js';

const A = 'https://example.test/a';
const B = 'https://example.test/b';
const C = 'https://example.test/c';
const ok = (id = 'bk1') => json(201, { id });

const setup = (handler, { address = ADDRESS, apiKey = API_KEY } = {}) => {
  const clock = { t: 1_700_000_000_000 };
  const backend = fakeStorage();
  const store = createStore(backend);
  const logger = createLogger({ store, console: fakeConsole(), level: 'debug' });
  const fetch = fakeFetch(handler);
  const api = createApiClient({ getConfig: async () => ({ address, apiKey }), fetch, logger });
  const outbox = new OutboxModel({ api, store, logger, now: () => clock.t });
  const changes = [];
  outbox.addEventListener('change', () => changes.push(1));
  const audits = async () => (await logger.query({ category: 'audit' })).map((e) => ({ event: e.event, level: e.level, ...e.data }));
  const byUrl = async (url) => (await outbox.list()).find((i) => i.url === url);
  return { clock, backend, store, logger, fetch, api, outbox, changes, audits, byUrl };
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 2));
const posted = (fetch) => fetch.calls.map((c) => c.body.url);

test('enqueue adds a pending item, audits it, emits change and ignores a duplicate URL', async () => {
  const { outbox, changes, audits, clock } = setup(() => ok());
  const item = await outbox.enqueue({ url: A, title: 'Page A' });
  assert.deepEqual(item, {
    clientId: item.clientId, url: A, title: 'Page A', createdAt: new Date(clock.t).toISOString(),
    attempts: 0, state: 'pending', nextAttemptAt: 0, lastError: null,
  });
  assert.match(item.clientId, /^[0-9a-f-]{36}$/);
  assert.equal((await outbox.enqueue({ url: B, title: '' })).title, null);
  assert.deepEqual(await outbox.enqueue({ url: A, title: 'again' }), item);
  assert.equal((await outbox.list()).length, 2);
  assert.equal(changes.length, 2);
  assert.deepEqual((await audits()).map((a) => a.event), ['outbox.enqueue', 'outbox.enqueue']);
  assert.deepEqual(await outbox.state().then((s) => s.paused), false);
});

test('enqueue offline then flush: POST body is right, the item is removed and the send is audited', async () => {
  const { outbox, fetch, audits } = setup((call) => (call.body.url === A ? ok('bk-a') : json(200, { id: 'bk-b' })));
  await outbox.enqueue({ url: A, title: 'Page A' });
  await outbox.enqueue({ url: B });
  assert.deepEqual(await outbox.flush(), { sent: 2, failed: 0, deferred: 0, paused: false });
  assert.deepEqual(fetch.calls.map((c) => [c.method, c.path, c.body]), [
    ['POST', '/bookmarks', { type: 'link', url: A, title: 'Page A', source: 'extension' }],
    ['POST', '/bookmarks', { type: 'link', url: B, source: 'extension' }], // no title key when there is none
  ]);
  assert.deepEqual(await outbox.list(), []);
  const sent = (await audits()).filter((a) => a.event === 'outbox.sent');
  assert.deepEqual(sent.map(({ status, bookmarkId, created }) => [status, bookmarkId, created]), [
    [201, 'bk-a', true],
    [200, 'bk-b', false],
  ]);
});

test('400 marks the item failed and keeps it; later items still go out; retry() makes it pending and flush sends it', async () => {
  let reject = true;
  const { outbox, fetch, audits, byUrl } = setup((call) =>
    (reject && call.body.url === A ? json(400, { code: 'bad', message: 'Invalid url' }) : ok()));
  await outbox.enqueue({ url: A });
  await outbox.enqueue({ url: B });
  assert.deepEqual(await outbox.flush(), { sent: 1, failed: 1, deferred: 0, paused: false });
  const failed = await byUrl(A);
  assert.equal(failed.state, 'failed');
  assert.deepEqual(failed.lastError, { name: 'HttpError', status: 400, message: 'Invalid url' });
  assert.equal(await byUrl(B), undefined);
  assert.equal((await audits()).find((a) => a.event === 'outbox.failed').level, 'warn');

  await outbox.flush();
  assert.equal(fetch.calls.length, 2); // a failed item is not retried by flush

  reject = false;
  await outbox.retry(failed.clientId);
  assert.deepEqual(await byUrl(A), { ...failed, state: 'pending', attempts: 0, nextAttemptAt: 0, lastError: null });
  assert.deepEqual(await outbox.flush(), { sent: 1, failed: 0, deferred: 0, paused: false });
  assert.deepEqual(await outbox.list(), []);
  assert.ok((await audits()).some((a) => a.event === 'outbox.retry' && a.clientId === failed.clientId));
});

test('a failed item does not block the same URL being queued again', async () => {
  const { outbox } = setup(() => json(400, { message: 'no' }));
  await outbox.enqueue({ url: A });
  await outbox.flush();
  await outbox.enqueue({ url: A });
  assert.deepEqual((await outbox.list()).map((i) => i.state), ['failed', 'pending']);
});

test('401 pauses the outbox and stops at once; a paused flush sends nothing; resume() then flush sends everything', async () => {
  let keyOk = false;
  const { outbox, fetch, audits, byUrl } = setup(() => (keyOk ? ok() : text(401, 'Unauthorized')));
  await outbox.enqueue({ url: A });
  await outbox.enqueue({ url: B });
  assert.deepEqual(await outbox.flush(), { sent: 0, failed: 0, deferred: 0, paused: true });
  assert.equal(fetch.calls.length, 1);
  assert.equal((await outbox.state()).paused, true);
  assert.deepEqual([(await byUrl(A)).attempts, (await byUrl(B)).attempts, (await byUrl(B)).state], [0, 0, 'pending']);
  const paused = (await audits()).find((a) => a.event === 'outbox.paused');
  assert.equal(paused.level, 'warn');

  keyOk = true;
  assert.equal((await outbox.flush()).paused, true);
  assert.equal(fetch.calls.length, 1);

  await outbox.resume();
  await outbox.resume(); // second call is a no-op and is not audited again
  assert.equal((await audits()).filter((a) => a.event === 'outbox.resume').length, 1);
  assert.deepEqual(await outbox.flush(), { sent: 2, failed: 0, deferred: 0, paused: false });
  assert.deepEqual(await outbox.list(), []);
});

test('503 schedules a backoff retry and stops the run; the item is not retried before its time', async () => {
  let status = 503;
  const { outbox, fetch, clock, audits, byUrl } = setup(() => (status === 503 ? text(503, 'down') : ok()));
  await outbox.enqueue({ url: A });
  await outbox.enqueue({ url: B });
  const t0 = clock.t;
  assert.deepEqual(await outbox.flush(), { sent: 0, failed: 0, deferred: 1, paused: false });
  assert.deepEqual(posted(fetch), [A]); // the run stopped; B was not tried
  let item = await byUrl(A);
  assert.deepEqual([item.state, item.attempts, item.nextAttemptAt], ['pending', 1, t0 + 60_000]);
  assert.equal(item.lastError.status, 503);

  clock.t = t0 + 59_999;
  await outbox.flush();
  assert.equal((await byUrl(A)).attempts, 1);
  assert.deepEqual(posted(fetch), [A, B]); // only B was due; A is still backing off

  clock.t = t0 + 60_000;
  await outbox.flush(); // A fails again: the delay doubles
  item = await byUrl(A);
  assert.deepEqual([item.attempts, item.nextAttemptAt], [2, clock.t + 120_000]);
  assert.deepEqual(posted(fetch), [A, B, A]);

  status = 201;
  clock.t = item.nextAttemptAt;
  assert.equal((await outbox.flush()).sent, 2);
  const scheduled = (await audits()).filter((a) => a.event === 'outbox.retry-scheduled' && a.clientId === item.clientId);
  assert.deepEqual(scheduled.map((a) => [a.attempts, a.delayMs, a.error]), [[1, 60_000, 'HttpError'], [2, 120_000, 'HttpError']]);
});

test('429 uses Retry-After when the server sends it, backoff otherwise; backoff is capped at one hour', async () => {
  const { outbox, clock, byUrl } = setup((call) => json(429, {}, call.body.url === A ? { 'retry-after': '7' } : {}));
  await outbox.enqueue({ url: A });
  await outbox.flush();
  assert.equal((await byUrl(A)).nextAttemptAt, clock.t + 7000);

  const capped = setup(() => json(429, {}));
  await capped.outbox.enqueue({ url: B });
  for (let i = 0; i < 9; i++) {
    capped.clock.t = (await capped.byUrl(B)).nextAttemptAt;
    await capped.outbox.flush();
  }
  const item = await capped.byUrl(B);
  assert.equal(item.attempts, 9);
  assert.equal(item.nextAttemptAt, capped.clock.t + 3_600_000);
});

test('a network error counts the attempt, leaves nextAttemptAt alone and stops; the next flush sends in order', async () => {
  let online = false;
  const { outbox, fetch, audits, byUrl } = setup(() => {
    if (!online) throw new TypeError('fetch failed');
    return ok();
  });
  await outbox.enqueue({ url: A });
  await outbox.enqueue({ url: B });
  assert.deepEqual(await outbox.flush(), { sent: 0, failed: 0, deferred: 1, paused: false });
  assert.equal(fetch.calls.length, 1);
  const item = await byUrl(A);
  assert.deepEqual([item.state, item.attempts, item.nextAttemptAt, item.lastError.name], ['pending', 1, 0, 'NetworkError']);
  assert.equal((await byUrl(B)).attempts, 0);
  assert.ok((await audits()).some((a) => a.event === 'outbox.deferred' && a.attempts === 1));

  online = true;
  assert.equal((await outbox.flush()).sent, 2);
  assert.deepEqual(posted(fetch), [A, A, B]);
});

test('an unconfigured extension leaves the queue exactly as it was', async () => {
  const { outbox, fetch, backend } = setup(() => ok(), { address: '', apiKey: '' });
  await outbox.enqueue({ url: A });
  const before = structuredClone(backend.data.get(KEYS.outbox));
  assert.deepEqual(await outbox.flush(), { sent: 0, failed: 0, deferred: 0, paused: false });
  assert.equal(fetch.calls.length, 0);
  assert.deepEqual(backend.data.get(KEYS.outbox), before);
});

test('an unexpected error is logged, the item stays pending and flush still resolves', async () => {
  const { store, logger, backend } = setup(() => ok());
  const outbox = new OutboxModel({ api: { request: async () => { throw new Error('boom'); } }, store, logger });
  await outbox.enqueue({ url: A });
  assert.deepEqual(await outbox.flush(), { sent: 0, failed: 0, deferred: 0, paused: false });
  assert.deepEqual((await outbox.list()).map((i) => [i.state, i.attempts]), [['pending', 0]]);
  assert.ok((await logger.query({ level: 'error' })).some((e) => e.event === 'outbox.flush.error'));
  assert.ok(backend.data.get(KEYS.outbox));
});

test('concurrent flush() calls share one run and send each item exactly once', async () => {
  const { outbox, fetch } = setup(async () => {
    await tick();
    return ok();
  });
  await outbox.enqueue({ url: A });
  await outbox.enqueue({ url: B });
  await outbox.enqueue({ url: C });
  const [r1, r2, r3] = await Promise.all([outbox.flush(), outbox.flush(), outbox.flush()]);
  assert.deepEqual(r1, { sent: 3, failed: 0, deferred: 0, paused: false });
  assert.deepEqual([r2, r3], [r1, r1]);
  assert.deepEqual(posted(fetch), [A, B, C]);
  // The lock is released afterwards: a later run starts fresh.
  await outbox.enqueue({ url: 'https://example.test/d' });
  assert.equal((await outbox.flush()).sent, 1);
});

test('an item enqueued while a POST is in flight is kept and sent in the same flush', { timeout: 2000 }, async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { outbox, fetch } = setup(async (call) => {
    if (call.body.url === A) await gate;
    return ok();
  });
  await outbox.enqueue({ url: A });
  const run = outbox.flush();
  while (!fetch.calls.length) await tick();
  await outbox.enqueue({ url: B }); // would hang if the flush held the storage chain across the POST
  assert.deepEqual((await outbox.list()).map((i) => i.url), [A, B]);
  release();
  assert.equal((await run).sent, 2);
  assert.deepEqual(posted(fetch), [A, B]);
  assert.deepEqual(await outbox.list(), []);
});

test('an item removed while its POST is in flight stays removed, even if that POST then fails', { timeout: 2000 }, async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { outbox, fetch, audits } = setup(async () => {
    await gate;
    return text(503, 'down');
  });
  const item = await outbox.enqueue({ url: A });
  const run = outbox.flush();
  while (!fetch.calls.length) await tick();
  await outbox.remove(item.clientId);
  release();
  assert.deepEqual(await run, { sent: 0, failed: 0, deferred: 0, paused: false });
  assert.deepEqual(await outbox.list(), []);
  assert.ok(!(await audits()).some((a) => a.event === 'outbox.retry-scheduled'));
});

test('items removed and enqueued during a POST are respected when that POST then fails with 400', { timeout: 2000 }, async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { outbox, fetch } = setup(async (call) => {
    if (call.body.url === A) {
      await gate;
      return json(400, { message: 'bad' });
    }
    return ok();
  });
  await outbox.enqueue({ url: A });
  const other = await outbox.enqueue({ url: B });
  const run = outbox.flush();
  while (!fetch.calls.length) await tick();
  await outbox.remove(other.clientId);
  await outbox.enqueue({ url: C });
  release();
  assert.deepEqual(await run, { sent: 1, failed: 1, deferred: 0, paused: false });
  assert.deepEqual((await outbox.list()).map((i) => [i.url, i.state]), [[A, 'failed']]);
});

test('remove() deletes the item and audits it; unknown ids do nothing', async () => {
  const { outbox, audits, changes } = setup(() => ok());
  const item = await outbox.enqueue({ url: A });
  await outbox.remove('nope');
  await outbox.retry('nope');
  assert.equal(changes.length, 1);
  await outbox.remove(item.clientId);
  assert.deepEqual(await outbox.list(), []);
  assert.deepEqual((await audits()).map((a) => a.event), ['outbox.enqueue', 'outbox.remove']);
});
