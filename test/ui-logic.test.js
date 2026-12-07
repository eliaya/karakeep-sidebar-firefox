// The DOM-free parts of the UI layer: URL vetting, debounce, navigation state, status lines, wording.
import './helpers.js'; // installs the browser.i18n double
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { httpUrl, hostOf } from '../src/core/url.js';
import { debounce } from '../src/core/debounce.js';
import { openUrl } from '../src/models/bookmark-model.js';
import { initialNav, navigate, screenOf, currentTab } from '../src/controllers/sidebar-state.js';
import { statusLines } from '../src/views/sidebar/status-bar.js';
import { errorText } from '../src/views/text.js';

const ADDRESS = 'https://kk.example.test';

test('httpUrl accepts only http(s) and refuses javascript:, data:, file: and garbage', () => {
  assert.equal(httpUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(httpUrl('http://192.168.1.2:3000'), 'http://192.168.1.2:3000/');
  for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', ' javascript:alert(1)', 'data:text/html,<b>x</b>',
    'file:///etc/passwd', 'moz-extension://x/y', 'about:blank', '/relative', '', null, undefined]) {
    assert.equal(httpUrl(bad), null, String(bad));
  }
  assert.equal(hostOf('https://www.example.com/x'), 'example.com');
  assert.equal(hostOf('javascript:alert(1)'), '');
});

test('openUrl opens links at their own URL, notes and files at the Karakeep preview, nothing unsafe', () => {
  assert.equal(openUrl({ id: 'a', type: 'link', url: 'https://example.com/' }, ADDRESS), 'https://example.com/');
  assert.equal(openUrl({ id: 'a', type: 'link', url: 'javascript:alert(1)' }, ADDRESS), null);
  assert.equal(openUrl({ id: 'n 1', type: 'text', url: null }, ADDRESS), `${ADDRESS}/dashboard/preview/n%201`);
  assert.equal(openUrl({ id: 'f', type: 'asset', url: 'https://source.example/' }, ADDRESS), `${ADDRESS}/dashboard/preview/f`);
  assert.equal(openUrl({ id: 'f', type: 'asset' }, ''), null);
  assert.equal(openUrl({ id: 'p', type: 'link', url: 'https://queued.example/', pending: true }, ADDRESS), 'https://queued.example/');
});

test('debounce runs once with the last arguments after the quiet period; cancel drops it', async () => {
  const calls = [];
  const run = debounce((v) => calls.push(v), 20);
  run('a');
  run('ab');
  run('abc');
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(calls, ['abc']);
  run('x');
  run.cancel();
  await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(calls, ['abc']);
});

test('navigation: scopes, the lists/tags picker, picking, back and search', () => {
  assert.deepEqual([screenOf(initialNav), currentTab(initialNav)], ['bookmarks', 'all']);

  let nav = navigate(initialNav, { type: 'scope', kind: 'lists' });
  assert.deepEqual([screenOf(nav), currentTab(nav)], ['picker', 'lists']);

  nav = navigate(nav, { type: 'pick', kind: 'list', id: 'L1', name: '閱讀清單' });
  assert.deepEqual([screenOf(nav), currentTab(nav), nav.crumb, nav.scope], ['bookmarks', 'lists', '閱讀清單', { kind: 'list', id: 'L1' }]);

  nav = navigate(nav, { type: 'back' });
  assert.deepEqual([screenOf(nav), nav.crumb], ['picker', null]);

  nav = navigate(nav, { type: 'search', query: '  rust  ' });
  assert.deepEqual([screenOf(nav), currentTab(nav), nav.query], ['search', null, 'rust']);
  nav = navigate(nav, { type: 'search', query: '' });
  assert.equal(screenOf(nav), 'picker'); // clearing the search returns to where you were

  nav = navigate(nav, { type: 'scope', kind: 'favourites' });
  assert.deepEqual([screenOf(nav), currentTab(nav), nav.picking, nav.crumb], ['bookmarks', 'favourites', null, null]);
  assert.throws(() => navigate(nav, { type: 'nope' }), TypeError);
});

test('statusLines is empty when all is well and lists offline, pending, paused, failed and errors otherwise', () => {
  assert.deepEqual(statusLines({}), []);
  const items = [{ state: 'pending' }, { state: 'pending' }, { state: 'failed' }];
  const lines = statusLines({
    offline: true, lastSync: { at: '2026-12-05T09:30:00.000Z', count: 3 }, outbox: { items, paused: false },
    error: { name: 'RateLimitedError', status: 429 },
  });
  assert.deepEqual(lines.map((l) => l.icon), ['alert', 'offline', 'clock', 'alert']);
  assert.match(lines[0].text, /稍後再試/);
  assert.equal(lines[0].action.command, 'retry-load');
  assert.match(lines[1].text, /^離線/);
  assert.match(lines[1].text, /上次完整同步/);
  assert.equal(lines[2].text, '2 筆待同步');
  assert.equal(lines[3].tone, 'error');

  const paused = statusLines({ outbox: { items: [{ state: 'pending' }], paused: true }, error: { name: 'UnauthorizedError' } });
  assert.equal(paused[0].action.command, 'options');
  assert.match(paused[1].text, /暫停/);
  assert.equal(paused[1].action.command, 'options');
});

test('errorText gives Chinese wording for every error class, including serialized ones', () => {
  for (const name of ['UnauthorizedError', 'RateLimitedError', 'ConfigError', 'NetworkError', 'TimeoutError', 'TypeError', 'Weird']) {
    assert.match(errorText({ name }), /[一-鿿]/, name);
  }
  assert.match(errorText({ name: 'HttpError', status: 503 }), /503/);
  assert.match(errorText({ name: 'HttpError', status: 200 }), /不是 Karakeep API/);
  assert.equal(typeof errorText(undefined), 'string');
});
