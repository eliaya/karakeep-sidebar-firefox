// Bookmarks: online reads written through to a local cache, offline reads and search from that cache,
// "sync everything", adding (sent now, or queued in the outbox when the server is unreachable) and deleting.
// Pending outbox items are merged into results on read only; they never enter the cache.

import { KEYS } from '../core/store.js';
import { isTransient } from './api-client.js';
import { httpUrl } from '../core/url.js';

export const PAGE_SIZE = 50;
export const SYNC_PAGE_SIZE = 100;

/** @typedef {{kind: 'all' | 'favourites' | 'archived'} | {kind: 'list' | 'tag', id: string}} Scope */

export const scopeKey = (scope) =>
  (scope.kind === 'list' || scope.kind === 'tag' ? `${scope.kind}:${scope.id}` : scope.kind);

function endpoint(scope) {
  switch (scope.kind) {
    case 'all': return { path: '/bookmarks', query: { archived: false } }; // like the Karakeep web home
    case 'favourites': return { path: '/bookmarks', query: { favourited: true } };
    case 'archived': return { path: '/bookmarks', query: { archived: true } };
    case 'list': return { path: `/lists/${encodeURIComponent(scope.id)}/bookmarks` };
    case 'tag': return { path: `/tags/${encodeURIComponent(scope.id)}/bookmarks` };
    default: throw new TypeError(`Unknown scope: ${scope.kind}`);
  }
}

/** What the UI needs to draw a row. Notes, summaries and page content are deliberately left out. */
export function slimBookmark(b) {
  const content = b.content ?? {};
  const link = content.type === 'link';
  return {
    id: b.id,
    type: content.type ?? 'unknown',
    title: b.title || content.title || content.fileName || content.text?.slice(0, 120) || null,
    url: (link ? content.url : content.sourceUrl) ?? null,
    favicon: (link && content.favicon) || null,
    imageUrl: (link && content.imageUrl) || null,
    tags: (b.tags ?? []).map(({ id, name }) => ({ id, name })),
    favourited: Boolean(b.favourited),
    archived: Boolean(b.archived),
    createdAt: b.createdAt,
  };
}

/**
 * Where opening a bookmark goes: its own http(s) URL for links, Karakeep's preview page for notes and files.
 * Null when there is nothing safe to open. `address` is the normalized server address from settings.
 */
export function openUrl(bookmark, address) {
  if (bookmark.type === 'link') return httpUrl(bookmark.url);
  return httpUrl(address) && `${address}/dashboard/preview/${encodeURIComponent(bookmark.id)}`;
}

const pendingItem = (item) => ({
  id: `pending:${item.clientId}`, clientId: item.clientId, type: 'link', title: item.title, url: item.url,
  favicon: null, imageUrl: null, tags: [], favourited: false, archived: false, createdAt: item.createdAt,
  pending: true, failed: item.state === 'failed',
});

export class BookmarkModel extends EventTarget {
  #api;
  #store;
  #logger;
  #outbox;
  #sync = null;

  /** @param {{outbox: {list: Function, enqueue: Function}}} deps pages only read the outbox (list) */
  constructor({ api, store, logger, outbox }) {
    super();
    this.#api = api;
    this.#store = store;
    this.#logger = logger;
    this.#outbox = outbox;
  }

  #remember(items) {
    return this.#store.update(KEYS.bookmarks, {}, (cache) => {
      for (const item of items) cache[item.id] = item;
      return cache;
    });
  }

  /** Pending outbox items first, unless the server already has that URL. */
  async #withPending(items) {
    const known = new Set(items.map((i) => i.url));
    const pending = (await this.#outbox.list()).filter((p) => !known.has(p.url)).map(pendingItem);
    return [...pending, ...items];
  }

  /** @param {Scope} scope @returns {Promise<{items: object[], nextCursor: string | null, offline: boolean}>} */
  async loadPage(scope, { cursor = null, limit = PAGE_SIZE } = {}) {
    const key = scopeKey(scope);
    const { path, query } = endpoint(scope);
    const withPending = (items) => (scope.kind === 'all' && !cursor ? this.#withPending(items) : items);
    let items;
    let nextCursor;
    try {
      const { data } = await this.#api.request('GET', path, { query: { ...query, limit, cursor } });
      items = data.bookmarks.map(slimBookmark);
      nextCursor = data.nextCursor ?? null;
    } catch (err) {
      if (!isTransient(err)) throw err;
      this.#logger.debug('bookmarks.offline', { scope: key, error: err.name });
      return { items: await withPending(cursor ? [] : await this.readCached(scope)), nextCursor: null, offline: true };
    }
    await this.#remember(items);
    await this.#store.update(KEYS.scopes, {}, (scopes) => {
      const ids = items.map((i) => i.id);
      // A first page goes in front of what is cached, so one refresh does not shrink a full offline sync.
      scopes[key] = [...new Set(cursor ? [...(scopes[key] ?? []), ...ids] : [...ids, ...(scopes[key] ?? [])])];
      return scopes;
    });
    return { items: await withPending(items), nextCursor, offline: false };
  }

  /** @param {Scope} scope */
  async readCached(scope) {
    const ids = (await this.#store.get(KEYS.scopes, {}))[scopeKey(scope)] ?? [];
    const cache = await this.#store.get(KEYS.bookmarks, {});
    return ids.map((id) => cache[id]).filter(Boolean);
  }

  async search(q, { cursor = null, limit = PAGE_SIZE } = {}) {
    let items;
    let nextCursor;
    try {
      const { data } = await this.#api.request('GET', '/bookmarks/search', { query: { q, limit, cursor } });
      items = data.bookmarks.map(slimBookmark);
      nextCursor = data.nextCursor ?? null;
    } catch (err) {
      if (!isTransient(err)) throw err;
      this.#logger.debug('bookmarks.search.offline', { error: err.name });
      return { items: cursor ? [] : await this.searchLocal(q), nextCursor: null, offline: true };
    }
    await this.#remember(items);
    return { items, nextCursor, offline: false };
  }

  /** Every whitespace-separated term must appear in title, URL or a tag name. Newest first, pending items on top. */
  async searchLocal(q) {
    const terms = String(q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const matches = (b) => {
      const text = `${b.title ?? ''} ${b.url ?? ''} ${b.tags.map((t) => t.name).join(' ')}`.toLowerCase();
      return terms.every((term) => text.includes(term));
    };
    const cached = Object.values(await this.#store.get(KEYS.bookmarks, {}))
      .filter(matches)
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    return (await this.#withPending(cached)).filter((i) => !i.pending || matches(i));
  }

  /**
   * Downloads every bookmark for offline use. Single-flight. The cache is replaced only after the last page
   * arrived, so a failed run changes nothing and deleted bookmarks are pruned.
   * @returns {Promise<{count: number, pages: number}>}
   */
  syncAll() {
    this.#sync ??= this.#syncAll().finally(() => {
      this.#sync = null;
    });
    return this.#sync;
  }

  async #syncAll() {
    const byId = new Map();
    const seen = new Set();
    let cursor = null;
    let pages = 0;
    try {
      do {
        const { data } = await this.#api.request('GET', '/bookmarks', { query: { limit: SYNC_PAGE_SIZE, cursor } });
        pages++;
        for (const b of data.bookmarks) byId.set(b.id, slimBookmark(b));
        this.dispatchEvent(new CustomEvent('sync-progress', { detail: { pages, count: byId.size } }));
        cursor = data.nextCursor ?? null;
        if (seen.has(cursor)) break; // a server that repeats its cursor would loop forever
        seen.add(cursor);
      } while (cursor);

      const all = [...byId.values()];
      const derived = {
        all: all.filter((b) => !b.archived).map((b) => b.id),
        favourites: all.filter((b) => b.favourited).map((b) => b.id),
        archived: all.filter((b) => b.archived).map((b) => b.id),
      };
      for (const b of all) for (const tag of b.tags) (derived[`tag:${tag.id}`] ??= []).push(b.id);
      await this.#store.update(KEYS.bookmarks, {}, () => Object.fromEntries(byId));
      await this.#store.update(KEYS.scopes, {}, (scopes) => {
        const lists = Object.entries(scopes).filter(([key]) => key.startsWith('list:'));
        return { ...Object.fromEntries(lists), ...derived };
      });
    } catch (err) {
      this.#logger.audit('bookmarks.sync-all.failed', { error: err.name, pages, count: byId.size }, 'warn');
      throw err;
    }
    await this.#store.set(KEYS.lastSync, { at: new Date().toISOString(), count: byId.size });
    this.#logger.audit('bookmarks.sync-all', { count: byId.size, pages });
    return { count: byId.size, pages };
  }

  /**
   * Adds a link: sent now, or queued when the server is unreachable. Other errors (400, 401, not configured) are
   * thrown, because queuing would only repeat them.
   * @returns {Promise<{state: 'sent', created: boolean, bookmark: object} | {state: 'queued', item: object}>}
   */
  async add({ url, title }) {
    const target = String(url ?? '').trim();
    if (!/^https?:$/.test(new URL(target).protocol)) throw new TypeError('Only http and https URLs can be added');
    const body = { type: 'link', url: target, source: 'extension' };
    if (title?.trim()) body.title = title.trim();

    let res;
    try {
      res = await this.#api.request('POST', '/bookmarks', { body });
    } catch (err) {
      if (isTransient(err)) {
        const item = await this.#outbox.enqueue({ url: target, title: body.title });
        this.#logger.audit('bookmark.add.queued', { url: target, clientId: item.clientId, reason: err.name });
        return { state: 'queued', item };
      }
      this.#logger.audit('bookmark.add.failed', { url: target, error: err.name, status: err.status ?? null }, 'warn');
      throw err;
    }
    const bookmark = slimBookmark(res.data);
    await this.#remember([bookmark]);
    await this.#store.update(KEYS.scopes, {}, (scopes) => {
      scopes.all = [...new Set([bookmark.id, ...(scopes.all ?? [])])];
      return scopes;
    });
    const created = res.status === 201;
    this.#logger.audit('bookmark.add.sent', { url: target, id: bookmark.id, status: res.status, created });
    return { state: 'sent', created, bookmark };
  }

  /**
   * Permanently deletes a bookmark on the server, then drops it from the cache. A 404 counts as deleted (it is
   * already gone). Nothing is queued when offline: the error is thrown and the cache is left alone.
   */
  async remove(id) {
    if (!id) throw new TypeError('A bookmark id is required');
    let status;
    try {
      ({ status } = await this.#api.request('DELETE', `/bookmarks/${encodeURIComponent(id)}`));
    } catch (err) {
      if (err.status !== 404) {
        this.#logger.audit('bookmark.delete.failed', { id, error: err.name, status: err.status ?? null }, 'warn');
        throw err;
      }
      status = 404;
    }
    await this.#store.update(KEYS.bookmarks, {}, (cache) => {
      delete cache[id];
      return cache;
    });
    await this.#store.update(KEYS.scopes, {}, (scopes) => {
      for (const [key, list] of Object.entries(scopes)) scopes[key] = list.filter((x) => x !== id);
      return scopes;
    });
    this.#logger.audit('bookmark.delete', { id, status });
  }
}
