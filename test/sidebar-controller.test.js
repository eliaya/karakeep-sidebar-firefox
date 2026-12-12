// The sidebar controller with stand-in views and models: what it asks the background page to do.
import './helpers.js'; // installs the browser.i18n double
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SidebarController } from '../src/controllers/sidebar-controller.js';
import { MSG } from '../src/core/messages.js';
import { ADDRESS, API_KEY } from './helpers.js';

globalThis.addEventListener ??= () => {}; // the controller listens for 'online' on the page

/** A view that accepts any method call and can emit events like the real ones. */
const fakeView = () => new Proxy(new EventTarget(), {
  get: (target, key) => (key in target ? target[key].bind(target) : () => {}),
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(pages) {
  const sent = [];
  const browser = {
    storage: { onChanged: { addListener() {} } },
    runtime: { sendMessage: async (msg) => (sent.push(msg.type), { ok: true, result: {} }) },
  };
  const views = Object.fromEntries(['toolbar', 'addForm', 'nav', 'status', 'list', 'picker'].map((name) => [name, fakeView()]));
  const controller = new SidebarController({
    browser,
    store: { get: async (key, fallback) => fallback },
    logger: { setLevel() {}, audit() {}, warn() {}, debug() {} },
    settings: { load: async () => ({ address: ADDRESS, apiKey: API_KEY, logLevel: 'info', viewMode: 'list' }) },
    outbox: { state: async () => ({ items: [], paused: false }) },
    bookmarks: { loadPage: async () => pages.shift() },
    taxonomy: {},
    views,
  });
  return { controller, views, sent };
}

const page = (offline) => ({ items: [{ id: 'b1', type: 'link', url: 'https://example.test/', tags: [] }], nextCursor: null, offline });

test('reconnecting to a server that came back flushes the outbox', async () => {
  const { controller, views, sent } = setup([page(true), page(false)]);
  await controller.start(); // server down: cached list
  await settle();
  sent.length = 0;

  views.status.dispatchEvent(new CustomEvent('command', { detail: 'retry-load' })); // "Reconnect"
  await settle();
  assert.deepEqual(sent, [MSG.FLUSH_OUTBOX]);
});

test('staying online does not send extra flushes', async () => {
  const { controller, views, sent } = setup([page(false), page(false)]);
  await controller.start();
  await settle();
  sent.length = 0;

  views.status.dispatchEvent(new CustomEvent('command', { detail: 'retry-load' }));
  await settle();
  assert.deepEqual(sent, []);
});

test('a failed delete puts the button back and shows why; deleting the last row reloads the list', async () => {
  const { controller, views } = setup([page(false), page(false)]);
  await controller.start();
  await settle();
  const calls = [];
  views.list.deleteFailed = (id) => calls.push(['deleteFailed', id]);
  views.list.remove = (id) => (calls.push(['remove', id]), 0); // nothing left
  views.list.show = () => calls.push(['show']);
  views.status.render = (lines) => calls.push(['status', lines.map((l) => l.tone ?? null)]);
  let answer = { ok: false, error: { name: 'NetworkError', message: 'down' } };
  controller.browser.runtime.sendMessage = async (msg) => (calls.push([msg.type, msg.id]), answer);

  views.list.dispatchEvent(new CustomEvent('delete', { detail: 'b1' }));
  await settle();
  assert.deepEqual(calls, [[MSG.DELETE_BOOKMARK, 'b1'], ['deleteFailed', 'b1'], ['status', ['error']]]);

  calls.length = 0;
  answer = { ok: true };
  views.list.dispatchEvent(new CustomEvent('delete', { detail: 'b1' }));
  await settle();
  assert.deepEqual(calls, [[MSG.DELETE_BOOKMARK, 'b1'], ['remove', 'b1'], ['show']]);
});
