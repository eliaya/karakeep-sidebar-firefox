import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveMessage } from '../src/core/save-feedback.js';
import { ConfigError, UnauthorizedError, HttpError } from '../src/models/api-client.js';
import { API_KEY } from './helpers.js';

const url = 'https://example.com/';

test('saveMessage: a tab without an http(s) URL is rejected', () => {
  assert.equal(saveMessage({ url: null }), '此頁面無法儲存到 Karakeep');
});

test('saveMessage: sent, already existing and queued', () => {
  assert.equal(saveMessage({ url, result: { state: 'sent', created: true } }), '已儲存到 Karakeep');
  assert.equal(saveMessage({ url, result: { state: 'sent', created: false } }), 'Karakeep 已有這個書籤');
  assert.equal(saveMessage({ url, result: { state: 'queued' } }), '離線中，已排入佇列，恢復連線後自動同步');
});

test('saveMessage: not configured and 401 point to the settings page', () => {
  assert.match(saveMessage({ url, error: new ConfigError('x') }), /設定頁設定伺服器網址/);
  assert.match(saveMessage({ url, error: new UnauthorizedError('x', { status: 401 }) }), /API key 無效/);
});

test('saveMessage: other errors give a short reason', () => {
  assert.equal(saveMessage({ url, error: new HttpError('HTTP 400', { status: 400 }) }), '儲存失敗：HTTP 400');
  assert.ok(saveMessage({ url, error: new Error('x'.repeat(500)) }).length < 100);
  assert.ok(!saveMessage({ url, error: new Error('boom') }).includes(API_KEY));
});
