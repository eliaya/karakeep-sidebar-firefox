import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TaxonomyModel, buildListTree } from '../src/models/taxonomy-model.js';
import { createApiClient, UnauthorizedError } from '../src/models/api-client.js';
import { createStore, KEYS } from '../src/core/store.js';
import { createLogger } from '../src/core/logger.js';
import { fakeStorage, fakeFetch, fakeConsole, json, text, API_KEY, ADDRESS } from './helpers.js';

const setup = (handler) => {
  const backend = fakeStorage();
  const store = createStore(backend);
  const logger = createLogger({ store, console: fakeConsole(), level: 'debug' });
  const fetch = fakeFetch(handler);
  const api = createApiClient({ getConfig: async () => ({ address: ADDRESS, apiKey: API_KEY }), fetch, logger });
  return { backend, fetch, taxonomy: new TaxonomyModel({ api, store, logger }) };
};

const list = (id, name, parentId = null) => ({ id, name, icon: '📁', parentId, type: 'manual', public: false, description: null });
const names = (nodes) => nodes.map((n) => n.name);

test('buildListTree nests by parentId, sorts siblings by name and turns orphans into roots', () => {
  const tree = buildListTree([
    { id: 'c2', name: 'Beta', parentId: 'p', icon: null, type: 'manual' },
    { id: 'p', name: 'Parent', parentId: null, icon: null, type: 'manual' },
    { id: 'c1', name: 'alpha', parentId: 'p', icon: null, type: 'smart' },
    { id: 'g', name: 'Grandchild', parentId: 'c1', icon: null, type: 'manual' },
    { id: 'o', name: 'Orphan', parentId: 'gone', icon: null, type: 'manual' },
    { id: 'a', name: 'Aardvark', parentId: null, icon: null, type: 'manual' },
  ]);
  assert.deepEqual(names(tree), ['Aardvark', 'Orphan', 'Parent']);
  const parent = tree[2];
  assert.deepEqual(names(parent.children), ['alpha', 'Beta']);
  assert.deepEqual(names(parent.children[0].children), ['Grandchild']);
  assert.deepEqual(parent.children[1].children, []);
  assert.deepEqual(Object.keys(parent).sort(), ['children', 'icon', 'id', 'name', 'parentId', 'type']);
  assert.deepEqual(buildListTree([]), []);
});

test('loadLists returns the tree, caches slim lists and drops other fields', async () => {
  const { taxonomy, backend, fetch } = setup(() => json(200, { lists: [list('b', 'B'), list('a', 'A', 'b')] }));
  const { tree, offline } = await taxonomy.loadLists();
  assert.equal(offline, false);
  assert.deepEqual(names(tree), ['B']);
  assert.deepEqual(names(tree[0].children), ['A']);
  assert.equal(fetch.calls[0].path, '/lists');
  assert.deepEqual(backend.data.get(KEYS.lists), [
    { id: 'b', name: 'B', icon: '📁', parentId: null, type: 'manual' },
    { id: 'a', name: 'A', icon: '📁', parentId: 'b', type: 'manual' },
  ]);
});

test('loadLists falls back to the cached lists when offline, and to an empty tree when there is no cache', async () => {
  let online = true;
  const { taxonomy } = setup(() => {
    if (!online) throw new TypeError('fetch failed');
    return json(200, { lists: [list('a', 'A')] });
  });
  online = false;
  assert.deepEqual(await taxonomy.loadLists(), { tree: [], offline: true });
  online = true;
  await taxonomy.loadLists();
  online = false;
  const { tree, offline } = await taxonomy.loadLists();
  assert.equal(offline, true);
  assert.deepEqual(names(tree), ['A']);
});

test('loadLists and loadTags rethrow non-transient errors instead of serving the cache', async () => {
  const { taxonomy } = setup(() => text(401, 'Unauthorized'));
  await assert.rejects(taxonomy.loadLists(), UnauthorizedError);
  await assert.rejects(taxonomy.loadTags(), UnauthorizedError);
});

const tag = (id, n = 1) => ({ id, name: `tag-${id}`, numBookmarks: n, numBookmarksByAttachedType: { human: n } });

test('loadTags pages with limit 100 until nextCursor is null and caches slim tags', async () => {
  const pages = { undefined: { tags: [tag('t1', 3), tag('t2')], nextCursor: 'c1' }, c1: { tags: [tag('t3')], nextCursor: null } };
  const { taxonomy, fetch, backend } = setup((call) => json(200, pages[call.query.cursor]));
  const { tags, offline } = await taxonomy.loadTags();
  assert.equal(offline, false);
  assert.deepEqual(tags, [
    { id: 't1', name: 'tag-t1', numBookmarks: 3 },
    { id: 't2', name: 'tag-t2', numBookmarks: 1 },
    { id: 't3', name: 'tag-t3', numBookmarks: 1 },
  ]);
  assert.equal(fetch.calls.length, 2);
  assert.deepEqual(fetch.calls.map((c) => c.query), [
    { sort: 'name', limit: '100' },
    { sort: 'name', limit: '100', cursor: 'c1' },
  ]);
  assert.deepEqual(backend.data.get(KEYS.tags), tags);
});

test('loadTags stops when the server repeats a cursor', async () => {
  let n = 0;
  const { taxonomy, fetch } = setup(() => json(200, { tags: [tag(`t${++n}`)], nextCursor: 'same' }));
  const { tags } = await taxonomy.loadTags();
  assert.equal(fetch.calls.length, 2);
  assert.equal(tags.length, 2);
});

test('loadTags serves the cache when a later page fails with a network error, and leaves the cache untouched', async () => {
  let failAt = Infinity;
  let calls = 0;
  const { taxonomy, backend } = setup((call) => {
    if (++calls >= failAt) throw new TypeError('fetch failed');
    return json(200, call.query.cursor ? { tags: [tag('t2')], nextCursor: null } : { tags: [tag('t1')], nextCursor: 'c1' });
  });
  const { tags: cached } = await taxonomy.loadTags();
  failAt = calls + 2; // fail on the second page of the next run
  const { tags, offline } = await taxonomy.loadTags();
  assert.equal(offline, true);
  assert.deepEqual(tags, cached);
  assert.deepEqual(backend.data.get(KEYS.tags), cached);
});
