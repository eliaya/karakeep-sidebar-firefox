import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, KEYS } from '../src/core/store.js';
import { createLogger, redact, MAX_ENTRIES } from '../src/core/logger.js';
import { fakeStorage, fakeConsole, API_KEY } from './helpers.js';

const setup = (opts = {}) => {
  const backend = fakeStorage();
  const store = createStore(backend);
  const out = fakeConsole();
  const logger = createLogger({ store, console: out, ...opts });
  return { backend, store, out, logger };
};

test('store: get returns fallback for a missing key and round-trips values', async () => {
  const store = createStore(fakeStorage());
  assert.deepEqual(await store.get('nope', []), []);
  await store.set('k', { a: 1 });
  assert.deepEqual(await store.get('k'), { a: 1 });
  await store.remove('k');
  assert.equal(await store.get('k'), undefined);
});

test('redact masks secret keys, Bearer strings, nested objects and Error fields', () => {
  const err = new Error(`failed with Bearer ${API_KEY}`);
  err.apiKey = API_KEY;
  const out = redact({
    apiKey: API_KEY,
    nested: { Authorization: `Bearer ${API_KEY}`, deeper: [{ token: API_KEY, ok: 'keep me' }] },
    header: `Authorization: Bearer ${API_KEY}`,
    err,
  });
  const s = JSON.stringify(out);
  assert.ok(!s.includes(API_KEY), s);
  assert.ok(s.includes('keep me'));
  assert.equal(out.err.name, 'Error');
});

test('logger: API key never reaches stored entries, the console mirror or the export', async () => {
  const { backend, out, logger } = setup({ level: 'debug' });
  const err = new Error('boom');
  err.authorization = `Bearer ${API_KEY}`;
  logger.audit('settings.change', { changed: ['apiKey'], apiKey: API_KEY, settings: { address: 'https://x', apiKey: API_KEY } });
  logger.debug('api.request', { headers: { Authorization: `Bearer ${API_KEY}` }, err });
  logger.error('oops', { message: `Bearer ${API_KEY}` });
  const exported = await logger.exportJson();
  await logger.query();

  assert.ok(!exported.includes(API_KEY));
  assert.ok(!backend.dump().includes(API_KEY));
  assert.ok(!JSON.stringify(out.lines).includes(API_KEY));
  assert.ok(exported.includes('settings.change'));
});

test('logger: entries have the documented shape; level threshold drops lower levels but never audit', async () => {
  const { logger } = setup({ level: 'info', now: () => new Date('2026-12-06T00:00:00Z') });
  logger.debug('hidden');
  logger.info('shown', { a: 1 });
  logger.audit('bookmark.open', { id: 'b1' });
  logger.setLevel('error');
  logger.warn('hidden too');
  logger.audit('still.audited');
  const all = await logger.query();
  assert.deepEqual(all.map((e) => e.event), ['shown', 'bookmark.open', 'still.audited']);
  const [e] = all;
  assert.deepEqual(Object.keys(e).sort(), ['category', 'data', 'event', 'id', 'level', 'ts']);
  assert.equal(e.ts, '2026-12-06T00:00:00.000Z');
  assert.equal(e.category, 'debug');
  assert.equal(all[1].category, 'audit');
  assert.throws(() => logger.setLevel('verbose'), TypeError);
});

test('logger: query filters by minimum level and category', async () => {
  const { logger } = setup({ level: 'debug' });
  logger.debug('d');
  logger.warn('w');
  logger.error('e');
  logger.audit('a');
  assert.deepEqual((await logger.query({ level: 'warn' })).map((e) => e.event), ['w', 'e']);
  assert.deepEqual((await logger.query({ category: 'audit' })).map((e) => e.event), ['a']);
});

test(`logger: ring buffer keeps only the newest ${MAX_ENTRIES} entries`, async () => {
  const { store, logger } = setup();
  for (let i = 0; i < MAX_ENTRIES + 50; i++) logger.info(`e${i}`);
  const logs = await logger.query();
  assert.equal(logs.length, MAX_ENTRIES);
  assert.equal(logs[0].event, 'e50');
  assert.equal(logs.at(-1).event, `e${MAX_ENTRIES + 49}`);
  assert.equal((await store.get(KEYS.logs)).length, MAX_ENTRIES);
});

test('logger: clear empties the buffer and audits itself; export audits itself', async () => {
  const { logger } = setup();
  logger.info('x');
  logger.info('y');
  await logger.clear();
  assert.deepEqual((await logger.query()).map((e) => [e.category, e.event, e.data]), [['audit', 'logs.clear', { count: 2 }]]);
  const exported = JSON.parse(await logger.exportJson());
  assert.equal(exported.length, 1);
  assert.deepEqual((await logger.query()).map((e) => e.event), ['logs.clear', 'logs.export']);
});

test('store: concurrent update() calls on one store never lose a write', async () => {
  const store = createStore(fakeStorage());
  await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      store.update('items', [], async (items) => {
        await new Promise((r) => setTimeout(r, 20 - i)); // later calls finish their async work first
        return [...items, i];
      }),
    ),
  );
  assert.deepEqual(await store.get('items'), Array.from({ length: 20 }, (_, i) => i));
  await assert.rejects(store.update('items', [], () => { throw new Error('fn failed'); }), /fn failed/);
  assert.equal((await store.update('items', [], (items) => [...items, 'after'])).at(-1), 'after');
});
