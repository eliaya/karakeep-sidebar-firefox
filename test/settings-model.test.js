import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SettingsModel, DEFAULT_SETTINGS } from '../src/models/settings-model.js';
import { ConfigError, UnauthorizedError } from '../src/models/api-client.js';
import { createStore, KEYS } from '../src/core/store.js';
import { createLogger } from '../src/core/logger.js';
import { fakeStorage, fakeFetch, fakeConsole, json, text, API_KEY, ADDRESS } from './helpers.js';

const setup = (handler = () => json(200, { id: 'u1', name: 'Tester', email: 'tester@example.test' })) => {
  const backend = fakeStorage();
  const logger = createLogger({ store: createStore(backend), console: fakeConsole(), level: 'info' });
  const fetch = fakeFetch(handler);
  const settings = new SettingsModel({ store: createStore(backend), logger, fetch });
  const events = [];
  settings.addEventListener('change', (e) => events.push(e.detail));
  const audits = async () => (await logger.query({ category: 'audit' })).map((e) => ({ event: e.event, level: e.level, ...e.data }));
  return { backend, logger, fetch, settings, events, audits };
};

test('load returns defaults on empty storage and merges what is stored', async () => {
  const { settings } = setup();
  assert.deepEqual(await settings.load(), DEFAULT_SETTINGS);
  await settings.save({ viewMode: 'grid' });
  assert.deepEqual(await settings.load(), { ...DEFAULT_SETTINGS, viewMode: 'grid' });
});

test('save normalizes the address, trims the key, returns the settings and emits change with the changed keys', async () => {
  const { settings, events, audits } = setup();
  const saved = await settings.save({ address: ` ${ADDRESS}/// `, apiKey: `  ${API_KEY}\n`, viewMode: 'grid' });
  assert.deepEqual(saved, { address: ADDRESS, apiKey: API_KEY, logLevel: 'info', viewMode: 'grid' });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].changed, ['address', 'apiKey', 'viewMode']);
  assert.deepEqual(events[0].settings, saved);
  const [entry] = await audits();
  assert.deepEqual(entry, {
    event: 'settings.change', level: 'info', changed: ['address', 'apiKey', 'viewMode'], address: ADDRESS, logLevel: 'info', viewMode: 'grid',
  });
});

test('save emits nothing and audits nothing when no value actually changed', async () => {
  const { settings, events, audits } = setup();
  await settings.save({ address: ADDRESS, logLevel: 'debug' });
  await settings.save({ address: `${ADDRESS}/`, logLevel: 'debug' }); // normalizes to the same value
  await settings.save({});
  await settings.save({ logLevel: 'info', viewMode: 'list' }); // not stored yet, but equals the default
  assert.equal(events.length, 2); // the first save, plus info back from debug
  assert.deepEqual(events.map((e) => e.changed), [['address', 'logLevel'], ['logLevel']]);
  assert.equal((await audits()).length, 2);
});

test('save allows an empty address (unset) and clears a stored one', async () => {
  const { settings } = setup();
  await settings.save({ address: ADDRESS });
  assert.equal((await settings.save({ address: '' })).address, '');
  assert.equal((await settings.save({ address: '   ' })).address, '');
});

test('save rejects unknown keys, bad enum values and bad addresses, and stores nothing', async () => {
  const { settings, backend, events } = setup();
  await assert.rejects(settings.save({ colour: 'red' }), TypeError);
  await assert.rejects(settings.save({ logLevel: 'verbose' }), TypeError);
  await assert.rejects(settings.save({ viewMode: 'table' }), TypeError);
  await assert.rejects(settings.save({ address: 'kk.example.com' }), ConfigError);
  await assert.rejects(settings.save({ viewMode: 'grid', logLevel: 'nope' }), TypeError);
  assert.equal(backend.data.has(KEYS.settings), false);
  assert.equal(events.length, 0);
});

test('save applies the new log level to the logger immediately', async () => {
  const { settings, logger } = setup();
  logger.debug('before');
  await settings.save({ logLevel: 'debug' });
  logger.debug('after');
  const events = (await logger.query()).map((e) => e.event);
  assert.ok(!events.includes('before'));
  assert.ok(events.includes('after'));
});

test('the API key reaches settings storage but never the logs, even though it is in the change list', async () => {
  const { settings, logger, backend, audits } = setup();
  await settings.save({ address: ADDRESS, apiKey: API_KEY });
  await logger.query(); // wait for pending log writes
  assert.ok(JSON.stringify(backend.data.get(KEYS.settings)).includes(API_KEY));
  assert.ok(!JSON.stringify(backend.data.get(KEYS.logs)).includes(API_KEY));
  const [entry] = await audits();
  assert.ok(entry.changed.includes('apiKey'));
  assert.ok(!('apiKey' in entry));
});

test('testConnection succeeds against GET /users/me with the stored settings', async () => {
  const { settings, fetch, audits } = setup();
  await settings.save({ address: ADDRESS, apiKey: API_KEY });
  assert.deepEqual(await settings.testConnection(), { ok: true, user: { id: 'u1', name: 'Tester' } });
  assert.equal(fetch.calls[0].path, '/users/me');
  assert.equal(fetch.calls[0].headers.Authorization, `Bearer ${API_KEY}`);
  assert.deepEqual((await audits()).at(-1), { event: 'settings.test-connection', level: 'info', ok: true });
});

test('testConnection tests an unsaved draft without storing it', async () => {
  const { settings, fetch, backend } = setup();
  const draft = { address: 'http://192.168.1.10:3000/', apiKey: ` ${API_KEY} ` };
  assert.equal((await settings.testConnection(draft)).ok, true);
  assert.equal(fetch.calls[0].url.origin, 'http://192.168.1.10:3000');
  assert.equal(fetch.calls[0].headers.Authorization, `Bearer ${API_KEY}`);
  assert.equal(backend.data.has(KEYS.settings), false);
});

test('testConnection rethrows the original error class and audits ok:false with the status', async () => {
  const { settings, audits } = setup(() => text(401, 'Unauthorized'));
  await assert.rejects(settings.testConnection({ address: ADDRESS, apiKey: 'wrong' }), UnauthorizedError);
  assert.deepEqual((await audits()).at(-1), {
    event: 'settings.test-connection', level: 'warn', ok: false, error: 'UnauthorizedError', status: 401,
  });
});

test('testConnection with nothing configured or a bad draft address fails as ConfigError and is audited', async () => {
  const { settings, fetch, audits } = setup();
  await assert.rejects(settings.testConnection(), ConfigError);
  await assert.rejects(settings.testConnection({ address: 'nope', apiKey: API_KEY }), ConfigError);
  assert.equal(fetch.calls.length, 0);
  assert.deepEqual((await audits()).map((a) => [a.event, a.ok, a.error]), [
    ['settings.test-connection', false, 'ConfigError'],
    ['settings.test-connection', false, 'ConfigError'],
  ]);
});
