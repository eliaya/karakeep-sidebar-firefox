import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BookmarkModel, slimBookmark, scopeKey, PAGE_SIZE, SYNC_PAGE_SIZE } from '../src/models/bookmark-model.js';
import { OutboxModel } from '../src/models/outbox-model.js';
import { createApiClient, HttpError, NetworkError, UnauthorizedError } from '../src/models/api-client.js';
import { createStore, KEYS } from '../src/core/store.js';
import { createLogger } from '../src/core/logger.js';
import { fakeStorage, fakeFetch, fakeConsole, json, text, API_KEY, ADDRESS } from './helpers.js';

const setup = (handler, { initial = {} } = {}) => {
  const backend = fakeStorage(initial);
  const store = createStore(backend);
  const logger = createLogger({ store, console: fakeConsole(), level: 'debug' });
  const fetch = fakeFetch(handler);
  const api = createApiClient({ getConfig: async () => ({ address: ADDRESS, apiKey: API_KEY }), fetch, logger });
  const outbox = new OutboxModel({ api, store, logger });
  const bookmarks = new BookmarkModel({ api, store, logger, outbox });
  const audits = async () => (await logger.query({ category: 'audit' })).map((e) => ({ event: e.event, level: e.level, ...e.data }));
  return { backend, store, logger, fetch, api, outbox, bookmarks, audits };
};

/** A server bookmark with plenty of fields the cache must not keep. */
const bm = (id, n = 0, extra = {}) => ({
  id,
  createdAt: new Date(Date.UTC(2026, 11, 1, 0, 0, n)).toISOString(),
  title: null,
  archived: false,
  favourited: false,
  tags: [],
  note: 'PRIVATE NOTE',
  summary: 'a long summary',
  content: {
    type: 'link', url: `https://example.test/${id}`, title: `Title ${id}`, favicon: `https://example.test/${id}.ico`,
    imageUrl: null, htmlContent: '<p>big page body</p>', description: 'desc',
  },
  ...extra,
});
const tagged = (...names) => names.map((name) => ({ id: `t-${name}`, name, attachedBy: 'human' }));
const page = (bookmarks, nextCursor = null) => json(200, { bookmarks, nextCursor });
const ids = (items) => items.map((i) => i.id);
const outboxSeed = (...items) => ({
  outbox: {
    paused: false,
    items: items.map(([url, state = 'pending', title = null], i) => ({
      clientId: `c${i}`, url, title, createdAt: '2026-12-06T00:00:00.000Z', attempts: 0, state, nextAttemptAt: 0, lastError: null,
    })),
  },
});

// ---- slimBookmark / scopeKey

test('scopeKey names every scope', () => {
  assert.deepEqual(
    [{ kind: 'all' }, { kind: 'favourites' }, { kind: 'archived' }, { kind: 'list', id: 'L1' }, { kind: 'tag', id: 'T1' }].map(scopeKey),
    ['all', 'favourites', 'archived', 'list:L1', 'tag:T1'],
  );
});

test('slimBookmark keeps what a row needs and drops notes, summaries and page content', () => {
  const slim = slimBookmark(bm('a', 1, { tags: tagged('x'), favourited: true }));
  assert.deepEqual(slim, {
    id: 'a', type: 'link', title: 'Title a', url: 'https://example.test/a', favicon: 'https://example.test/a.ico',
    imageUrl: null, tags: [{ id: 't-x', name: 'x' }], favourited: true, archived: false, createdAt: '2026-12-01T00:00:01.000Z',
  });
  const s = JSON.stringify(slim);
  for (const leaked of ['PRIVATE NOTE', 'big page body', 'long summary', 'desc', 'attachedBy']) assert.ok(!s.includes(leaked), leaked);
});

test('slimBookmark title falls back from the user title to the page title, file name, text, then null', () => {
  const link = (title, contentTitle) => slimBookmark(bm('a', 0, { title, content: { type: 'link', url: 'https://e.test', title: contentTitle } }));
  assert.equal(link('Mine', 'Page').title, 'Mine');
  assert.equal(link(null, 'Page').title, 'Page');
  assert.equal(link(null, null).title, null);
  const asset = slimBookmark({
    id: 'f', createdAt: 'x',
    content: { type: 'asset', assetType: 'pdf', assetId: 'as', fileName: 'paper.pdf', sourceUrl: 'https://e.test/p.pdf' },
  });
  assert.deepEqual([asset.title, asset.url, asset.favicon, asset.imageUrl], ['paper.pdf', 'https://e.test/p.pdf', null, null]);
  const long = 'x'.repeat(300);
  const note = slimBookmark({ id: 't', createdAt: 'x', content: { type: 'text', text: long, sourceUrl: null } });
  assert.deepEqual([note.title.length, note.url, note.type], [120, null, 'text']);
  const unknown = slimBookmark({ id: 'u', createdAt: 'x', content: { type: 'unknown' } });
  assert.deepEqual([unknown.title, unknown.url, unknown.type, unknown.tags], [null, null, 'unknown', []]);
});

// ---- loadPage

test('loadPage asks the right endpoint with the right query for each scope', async () => {
  const { bookmarks, fetch } = setup(() => page([]));
  await bookmarks.loadPage({ kind: 'all' });
  await bookmarks.loadPage({ kind: 'favourites' }, { cursor: 'c9' });
  await bookmarks.loadPage({ kind: 'archived' }, { limit: 10 });
  await bookmarks.loadPage({ kind: 'list', id: 'l 1/x' });
  await bookmarks.loadPage({ kind: 'tag', id: 't1' });
  assert.deepEqual(fetch.calls.map((c) => [c.method, c.path, c.query]), [
    ['GET', '/bookmarks', { archived: 'false', limit: '50' }],
    ['GET', '/bookmarks', { favourited: 'true', limit: '50', cursor: 'c9' }],
    ['GET', '/bookmarks', { archived: 'true', limit: '10' }],
    ['GET', '/lists/l%201%2Fx/bookmarks', { limit: '50' }],
    ['GET', '/tags/t1/bookmarks', { limit: '50' }],
  ]);
  assert.equal(PAGE_SIZE, 50);
  await assert.rejects(bookmarks.loadPage({ kind: 'nope' }), TypeError);
});

test('loadPage writes slim bookmarks through to the cache and appends later pages to the scope list', async () => {
  const pages = {
    undefined: () => page([bm('a', 3), bm('b', 2)], 'c1'),
    c1: () => page([bm('b', 2), bm('c', 1)], null), // b repeats across pages; it must not be listed twice
  };
  const { bookmarks, backend } = setup((call) => pages[call.query.cursor]());
  const first = await bookmarks.loadPage({ kind: 'tag', id: 'T' });
  assert.deepEqual([ids(first.items), first.nextCursor, first.offline], [['a', 'b'], 'c1', false]);
  assert.deepEqual(backend.data.get(KEYS.scopes), { 'tag:T': ['a', 'b'] });

  const second = await bookmarks.loadPage({ kind: 'tag', id: 'T' }, { cursor: 'c1' });
  assert.deepEqual([ids(second.items), second.nextCursor], [['b', 'c'], null]);
  assert.deepEqual(backend.data.get(KEYS.scopes), { 'tag:T': ['a', 'b', 'c'] });
  assert.deepEqual(Object.keys(backend.data.get(KEYS.bookmarks)).sort(), ['a', 'b', 'c']);
  assert.ok(!JSON.stringify(backend.data.get(KEYS.bookmarks)).includes('PRIVATE NOTE'));

  pages.undefined = () => page([bm('n', 4), bm('a', 3)], 'c1');
  await bookmarks.loadPage({ kind: 'tag', id: 'T' }); // a refreshed first page goes in front; older entries stay
  assert.deepEqual(backend.data.get(KEYS.scopes), { 'tag:T': ['n', 'a', 'b', 'c'] });
});

test('loadPage serves the cached scope when the network is down; a later page offline is empty', async () => {
  let online = true;
  const { bookmarks } = setup(() => {
    if (!online) throw new TypeError('fetch failed');
    return page([bm('a', 2), bm('b', 1)], 'c1');
  });
  const live = await bookmarks.loadPage({ kind: 'favourites' });
  online = false;
  const offline = await bookmarks.loadPage({ kind: 'favourites' });
  assert.deepEqual(offline, { items: live.items, nextCursor: null, offline: true });
  assert.deepEqual(await bookmarks.loadPage({ kind: 'favourites' }, { cursor: 'c1' }), { items: [], nextCursor: null, offline: true });
  assert.deepEqual(await bookmarks.loadPage({ kind: 'archived' }), { items: [], nextCursor: null, offline: true }); // never cached
});

test('loadPage rethrows 401 and 404 instead of pretending to be offline', async () => {
  const unauthorized = setup(() => text(401, 'Unauthorized'));
  await assert.rejects(unauthorized.bookmarks.loadPage({ kind: 'all' }), UnauthorizedError);
  const missing = setup(() => json(404, { code: 'NOT_FOUND', message: 'List not found' }));
  await assert.rejects(missing.bookmarks.loadPage({ kind: 'list', id: 'gone' }), (e) => e instanceof HttpError && e.status === 404);
});

test('loadPage puts pending outbox items first on the first page of "all" only, flags failed ones, skips known URLs', async () => {
  const initial = outboxSeed(['https://example.test/p1', 'failed', 'Queued one'], ['https://example.test/p2'], ['https://example.test/a']);
  const { bookmarks, backend } = setup(() => page([bm('a', 2), bm('b', 1)], 'c1'), { initial });
  const { items } = await bookmarks.loadPage({ kind: 'all' });
  assert.deepEqual(ids(items), ['pending:c0', 'pending:c1', 'a', 'b']); // p3 is already on the server as 'a'
  assert.deepEqual(
    items.slice(0, 2).map(({ pending, failed, title, favicon, tags, type }) => ({ pending, failed, title, favicon, tags, type })),
    [
      { pending: true, failed: true, title: 'Queued one', favicon: null, tags: [], type: 'link' },
      { pending: true, failed: false, title: null, favicon: null, tags: [], type: 'link' },
    ],
  );
  assert.deepEqual(backend.data.get(KEYS.scopes), { all: ['a', 'b'] }); // pending items never enter the cache
  assert.ok(!Object.keys(backend.data.get(KEYS.bookmarks)).some((id) => id.startsWith('pending:')));

  assert.deepEqual(ids((await bookmarks.loadPage({ kind: 'all' }, { cursor: 'c1' })).items), ['a', 'b']);
  assert.deepEqual(ids((await bookmarks.loadPage({ kind: 'favourites' })).items), ['a', 'b']);
});

test('loadPage offline still prepends pending items on the first page of "all"', async () => {
  let online = true;
  const { bookmarks } = setup(
    () => {
      if (!online) throw new TypeError('fetch failed');
      return page([bm('a', 1)]);
    },
    { initial: outboxSeed(['https://example.test/p1']) },
  );
  await bookmarks.loadPage({ kind: 'all' });
  online = false;
  const { items, offline } = await bookmarks.loadPage({ kind: 'all' });
  assert.equal(offline, true);
  assert.deepEqual(ids(items), ['pending:c0', 'a']);
});

// ---- search

test('search goes online and writes results through to the cache without making a scope list', async () => {
  const { bookmarks, fetch, backend } = setup(() => page([bm('a', 1)], 'next'));
  const res = await bookmarks.search('hello world', { cursor: 'c0', limit: 20 });
  assert.deepEqual([ids(res.items), res.nextCursor, res.offline], [['a'], 'next', false]);
  assert.deepEqual([fetch.calls[0].path, fetch.calls[0].query], ['/bookmarks/search', { q: 'hello world', limit: '20', cursor: 'c0' }]);
  assert.deepEqual(Object.keys(backend.data.get(KEYS.bookmarks)), ['a']);
  assert.equal(backend.data.has(KEYS.scopes), false);
});

const seeded = async () => {
  const kit = setup(() => page([]), {
    initial: { ...outboxSeed(['https://example.test/pending-alpha', 'pending', 'Alpha queued'], ['https://example.test/zzz']) },
  });
  await kit.store.set(KEYS.bookmarks, Object.fromEntries([
    slimBookmark(bm('old', 1, { title: 'Alpha guide', tags: tagged('Rust') })),
    slimBookmark(bm('new', 5, {
      title: 'Beta notes', content: { type: 'link', url: 'https://docs.example.test/ALPHA-page' }, tags: tagged('cooking'),
    })),
    slimBookmark(bm('tagonly', 3, { title: 'Gamma', tags: tagged('Alpha-lab') })),
    slimBookmark({ id: 'bare', createdAt: '2026-12-01T00:00:00.000Z', content: { type: 'unknown' } }),
  ].map((b) => [b.id, b])));
  return kit;
};

test('searchLocal matches title, URL and tag names, case-insensitively, newest first, pending first', async () => {
  const { bookmarks } = await seeded();
  assert.deepEqual(ids(await bookmarks.searchLocal('ALPHA')), ['pending:c0', 'new', 'tagonly', 'old']);
  assert.deepEqual(ids(await bookmarks.searchLocal('rust')), ['old']); // tag name
  assert.deepEqual(ids(await bookmarks.searchLocal('docs.example')), ['new']); // URL
});

test('searchLocal needs every term to match, anywhere in title + url + tags', async () => {
  const { bookmarks } = await seeded();
  assert.deepEqual(ids(await bookmarks.searchLocal('alpha rust')), ['old']); // title and tag
  assert.deepEqual(ids(await bookmarks.searchLocal('  alpha   cooking ')), ['new']); // url and tag, odd spacing
  assert.deepEqual(ids(await bookmarks.searchLocal('alpha nothing')), []);
  assert.deepEqual(ids(await bookmarks.searchLocal('alpha queued')), ['pending:c0']); // only the pending title has both
});

test('searchLocal returns nothing for an empty query and copes with items that have no title or url', async () => {
  const { bookmarks } = await seeded();
  assert.deepEqual(await bookmarks.searchLocal(''), []);
  assert.deepEqual(await bookmarks.searchLocal('   '), []);
  assert.deepEqual(await bookmarks.searchLocal(undefined), []);
  assert.deepEqual(ids(await bookmarks.searchLocal('null')), []); // a missing title is not the text "null"
});

test('search falls back to the local cache when offline; a later page offline is empty', async () => {
  const kit = await seeded();
  const offlineKit = setup(() => {
    throw new TypeError('fetch failed');
  }, { initial: Object.fromEntries(kit.backend.data) });
  const res = await offlineKit.bookmarks.search('rust');
  assert.deepEqual([ids(res.items), res.nextCursor, res.offline], [['old'], null, true]);
  assert.deepEqual((await offlineKit.bookmarks.search('rust', { cursor: 'c1' })).items, []);
});

test('search rethrows non-transient errors', async () => {
  const { bookmarks } = setup(() => text(401, 'Unauthorized'));
  await assert.rejects(bookmarks.search('x'), UnauthorizedError);
});

// ---- syncAll

const syncServer = (pages) => (call) => {
  const entry = pages[call.query.cursor ?? 'first'];
  if (entry instanceof Error) throw entry;
  return page(entry.items, entry.next);
};

test('syncAll walks 3 pages of 100 until nextCursor is null, then stops', async () => {
  const { bookmarks, fetch, backend, audits } = setup(syncServer({
    first: { items: [bm('a', 5), bm('b', 4)], next: 'c1' },
    c1: { items: [bm('c', 3)], next: 'c2' },
    c2: { items: [bm('d', 2)], next: null },
  }));
  const progress = [];
  bookmarks.addEventListener('sync-progress', (e) => progress.push(e.detail));
  assert.deepEqual(await bookmarks.syncAll(), { count: 4, pages: 3 });
  assert.equal(fetch.calls.length, 3);
  assert.deepEqual(fetch.calls.map((c) => [c.path, c.query.limit, c.query.cursor]), [
    ['/bookmarks', '100', undefined], ['/bookmarks', '100', 'c1'], ['/bookmarks', '100', 'c2'],
  ]);
  assert.equal(SYNC_PAGE_SIZE, 100);
  assert.deepEqual(progress, [{ pages: 1, count: 2 }, { pages: 2, count: 3 }, { pages: 3, count: 4 }]);
  assert.deepEqual(backend.data.get(KEYS.scopes).all, ['a', 'b', 'c', 'd']);
  assert.deepEqual(Object.keys(backend.data.get(KEYS.bookmarks)), ['a', 'b', 'c', 'd']);
  assert.equal(backend.data.get(KEYS.lastSync).count, 4);
  assert.ok(!Number.isNaN(Date.parse(backend.data.get(KEYS.lastSync).at)));
  assert.deepEqual((await audits()).find((a) => a.event === 'bookmarks.sync-all'), {
    event: 'bookmarks.sync-all', level: 'info', count: 4, pages: 3,
  });
});

test('syncAll stops when the server repeats a cursor and keeps what it fetched', async () => {
  const { bookmarks, fetch } = setup(syncServer({
    first: { items: [bm('a', 2)], next: 'same' },
    same: { items: [bm('b', 1)], next: 'same' },
  }));
  assert.deepEqual(await bookmarks.syncAll(), { count: 2, pages: 2 });
  assert.equal(fetch.calls.length, 2);
});

test('syncAll failing mid-way leaves the previous cache untouched and audits the failure', async () => {
  let broken = false;
  const pages = {
    first: { items: [bm('a', 3), bm('b', 2)], next: 'c1' },
    c1: { items: [bm('c', 1)], next: null },
  };
  const { bookmarks, backend, audits } = setup((call) => {
    if (broken && call.query.cursor === 'c1') throw new TypeError('fetch failed');
    return syncServer(pages)(call);
  });
  await bookmarks.syncAll();
  const before = JSON.stringify([backend.data.get(KEYS.bookmarks), backend.data.get(KEYS.scopes)]);

  broken = true;
  pages.first = { items: [bm('z', 9)], next: 'c1' }; // would replace the cache if the run were applied
  await assert.rejects(bookmarks.syncAll(), NetworkError);
  assert.equal(JSON.stringify([backend.data.get(KEYS.bookmarks), backend.data.get(KEYS.scopes)]), before);
  const failure = (await audits()).find((a) => a.event === 'bookmarks.sync-all.failed');
  assert.deepEqual(failure, { event: 'bookmarks.sync-all.failed', level: 'warn', error: 'NetworkError', pages: 1, count: 1 });
  assert.equal((await bookmarks.syncAll().catch((e) => e.name)), 'NetworkError'); // the lock was released
});

test('syncAll prunes deleted bookmarks, derives favourites, archived and tag scopes, and keeps list scopes', async () => {
  let items = [
    bm('a', 4, { favourited: true, tags: tagged('x', 'y') }),
    bm('b', 3, { archived: true, tags: tagged('x') }),
    bm('c', 2),
  ];
  const { bookmarks, backend } = setup(() => page(items));
  await bookmarks.syncAll();
  assert.deepEqual(backend.data.get(KEYS.scopes), {
    // "all" leaves archived bookmarks out, like the Karakeep web home
    all: ['a', 'c'], favourites: ['a'], archived: ['b'], 'tag:t-x': ['a', 'b'], 'tag:t-y': ['a'],
  });

  await backend.set({ [KEYS.scopes]: { ...backend.data.get(KEYS.scopes), 'list:L1': ['a', 'c'] } });
  items = [bm('a', 4, { tags: tagged('y') }), bm('b', 3)]; // c was deleted on the server; a lost a tag and its star
  await bookmarks.syncAll();
  assert.deepEqual(Object.keys(backend.data.get(KEYS.bookmarks)), ['a', 'b']);
  assert.deepEqual(backend.data.get(KEYS.scopes), {
    'list:L1': ['a', 'c'], all: ['a', 'b'], favourites: [], archived: [], 'tag:t-y': ['a'], // tag:t-x is gone
  });
  assert.deepEqual(ids(await bookmarks.readCached({ kind: 'list', id: 'L1' })), ['a']); // the pruned id is skipped
});

test('syncAll is single-flight', async () => {
  const { bookmarks, fetch } = setup(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return page([bm('a')]);
  });
  const [r1, r2] = await Promise.all([bookmarks.syncAll(), bookmarks.syncAll()]);
  assert.deepEqual([r1, r2], [{ count: 1, pages: 1 }, { count: 1, pages: 1 }]);
  assert.equal(fetch.calls.length, 1);
});

// ---- add

test('add online: 201 is sent, cached at the head of "all" and audited', async () => {
  const { bookmarks, fetch, backend, outbox, audits } = setup(() => json(201, bm('new', 9, { title: 'Hello' })), {
    initial: { [KEYS.scopes]: { all: ['x', 'new'] } },
  });
  const res = await bookmarks.add({ url: ' https://example.test/new ', title: ' Hello ' });
  assert.deepEqual([res.state, res.created, res.bookmark.id, res.bookmark.title], ['sent', true, 'new', 'Hello']);
  assert.deepEqual(fetch.calls.map((c) => [c.method, c.path, c.body]), [
    ['POST', '/bookmarks', { type: 'link', url: 'https://example.test/new', title: 'Hello', source: 'extension' }],
  ]);
  assert.deepEqual(backend.data.get(KEYS.scopes).all, ['new', 'x']);
  assert.equal(backend.data.get(KEYS.bookmarks).new.title, 'Hello');
  assert.deepEqual(await outbox.list(), []);
  assert.deepEqual((await audits()).find((a) => a.event === 'bookmark.add.sent'), {
    event: 'bookmark.add.sent', level: 'info', url: 'https://example.test/new', id: 'new', status: 201, created: true,
  });
});

test('add online: 200 means the URL already existed (created false); an empty title is not sent', async () => {
  const { bookmarks, fetch } = setup(() => json(200, bm('old', 1)));
  const res = await bookmarks.add({ url: 'https://example.test/old', title: '  ' });
  assert.deepEqual([res.state, res.created], ['sent', false]);
  assert.deepEqual(fetch.calls[0].body, { type: 'link', url: 'https://example.test/old', source: 'extension' });
});

test('add with the network down queues the URL in the outbox', async () => {
  const { bookmarks, outbox, audits, backend } = setup(() => {
    throw new TypeError('fetch failed');
  });
  const res = await bookmarks.add({ url: 'https://example.test/q', title: 'Queued' });
  assert.equal(res.state, 'queued');
  const [item] = await outbox.list();
  assert.deepEqual(res.item, item);
  assert.deepEqual([item.url, item.title, item.state], ['https://example.test/q', 'Queued', 'pending']);
  assert.deepEqual((await audits()).find((a) => a.event === 'bookmark.add.queued'), {
    event: 'bookmark.add.queued', level: 'info', url: 'https://example.test/q', clientId: item.clientId, reason: 'NetworkError',
  });
  assert.equal(backend.data.has(KEYS.bookmarks), false);
});

test('add queues on a 5xx too, but an HTTP 400 rethrows with nothing queued', async () => {
  const down = setup(() => text(503, 'down'));
  assert.equal((await down.bookmarks.add({ url: 'https://example.test/a' })).state, 'queued');

  const bad = setup(() => json(400, { code: 'bad', message: 'Invalid url' }));
  await assert.rejects(bad.bookmarks.add({ url: 'https://example.test/a' }), (e) => e instanceof HttpError && e.status === 400);
  assert.deepEqual(await bad.outbox.list(), []);
  assert.deepEqual((await bad.audits()).find((a) => a.event === 'bookmark.add.failed'), {
    event: 'bookmark.add.failed', level: 'warn', url: 'https://example.test/a', error: 'HttpError', status: 400,
  });

  const unauthorized = setup(() => text(401, 'Unauthorized'));
  await assert.rejects(unauthorized.bookmarks.add({ url: 'https://example.test/a' }), UnauthorizedError);
  assert.deepEqual(await unauthorized.outbox.list(), []);
});

test('add rejects anything that is not an http(s) URL before making a request', async () => {
  const { bookmarks, fetch, outbox } = setup(() => json(201, bm('x')));
  for (const bad of ['not a url', 'ftp://example.test/f', 'javascript:alert(1)', 'about:blank', '', undefined]) {
    await assert.rejects(bookmarks.add({ url: bad }), TypeError, String(bad));
  }
  assert.equal(fetch.calls.length, 0);
  assert.deepEqual(await outbox.list(), []);
});

test('a URL queued by add() while offline is sent by the next outbox flush with the same title', async () => {
  let online = false;
  const { bookmarks, outbox, fetch } = setup((call) => {
    if (!online) throw new TypeError('fetch failed');
    return json(201, bm('sent', 1, { content: { type: 'link', url: call.body.url } }));
  });
  await bookmarks.add({ url: 'https://example.test/later', title: ' Later ' });
  await bookmarks.add({ url: 'https://example.test/untitled', title: '' });
  online = true;
  fetch.calls.length = 0;
  assert.deepEqual(await outbox.flush(), { sent: 2, failed: 0, deferred: 0, paused: false });
  assert.deepEqual(fetch.calls.map((c) => c.body), [
    { type: 'link', url: 'https://example.test/later', title: 'Later', source: 'extension' },
    { type: 'link', url: 'https://example.test/untitled', source: 'extension' },
  ]);
  assert.deepEqual(await outbox.list(), []);
});

// ---- remove

const cachedKit = (handler) => setup(handler, {
  initial: {
    [KEYS.bookmarks]: { a: slimBookmark(bm('a')), b: slimBookmark(bm('b')) },
    [KEYS.scopes]: { all: ['a', 'b'], favourites: ['a'], 'list:L1': ['b', 'a'], 'tag:t-x': ['b'] },
  },
});
const afterRemovingA = { all: ['b'], favourites: [], 'list:L1': ['b'], 'tag:t-x': ['b'] };

test('remove sends DELETE, drops the bookmark from the cache and every scope list, and audits it', async () => {
  const { bookmarks, fetch, backend, audits } = cachedKit(() => new Response(null, { status: 204 }));
  assert.equal(await bookmarks.remove('a'), undefined);
  assert.deepEqual(fetch.calls.map((c) => [c.method, c.path]), [['DELETE', '/bookmarks/a']]);
  assert.deepEqual(Object.keys(backend.data.get(KEYS.bookmarks)), ['b']);
  assert.deepEqual(backend.data.get(KEYS.scopes), afterRemovingA);
  assert.deepEqual((await audits()).find((a) => a.event === 'bookmark.delete'), {
    event: 'bookmark.delete', level: 'info', id: 'a', status: 204,
  });
  await bookmarks.remove('a b');
  assert.equal(fetch.calls[1].path, '/bookmarks/a%20b');
});

test('remove treats 404 as already deleted: it resolves, prunes the cache the same way and audits status 404', async () => {
  const { bookmarks, backend, audits } = cachedKit(() => json(404, { code: 'NOT_FOUND', message: 'Bookmark not found' }));
  await bookmarks.remove('a');
  assert.deepEqual(Object.keys(backend.data.get(KEYS.bookmarks)), ['b']);
  assert.deepEqual(backend.data.get(KEYS.scopes), afterRemovingA);
  assert.deepEqual((await audits()).find((a) => a.event === 'bookmark.delete'), {
    event: 'bookmark.delete', level: 'info', id: 'a', status: 404,
  });
});

test('remove rethrows a 5xx or a network failure, leaves the cache alone, queues nothing and audits the failure', async () => {
  const cases = [
    [() => text(500, 'boom'), (e) => e instanceof HttpError && e.status === 500, { error: 'HttpError', status: 500 }],
    [() => { throw new TypeError('fetch failed'); }, (e) => e instanceof NetworkError, { error: 'NetworkError', status: null }],
  ];
  for (const [handler, expected, failure] of cases) {
    const { bookmarks, backend, outbox, audits } = cachedKit(handler);
    const snapshot = () => JSON.stringify([backend.data.get(KEYS.bookmarks), backend.data.get(KEYS.scopes)]);
    const before = snapshot();
    await assert.rejects(bookmarks.remove('a'), expected);
    assert.equal(snapshot(), before);
    assert.deepEqual(await outbox.list(), []);
    assert.deepEqual((await audits()).find((a) => a.event === 'bookmark.delete.failed'), {
      event: 'bookmark.delete.failed', level: 'warn', id: 'a', ...failure,
    });
  }
});

test('remove without an id rejects before making a request', async () => {
  const { bookmarks, fetch } = setup(() => new Response(null, { status: 204 }));
  for (const bad of [undefined, '']) await assert.rejects(bookmarks.remove(bad), TypeError, String(bad));
  assert.equal(fetch.calls.length, 0);
});
