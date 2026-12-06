// Lists (tree) and tags, cached for offline use.

import { KEYS } from '../core/store.js';
import { isTransient } from './api-client.js';

const byName = (a, b) => a.name.localeCompare(b.name);

/** Nests lists by parentId. A list whose parent is missing becomes a root. Siblings are sorted by name. */
export function buildListTree(lists) {
  const nodes = new Map(lists.map((list) => [list.id, { ...list, children: [] }]));
  const roots = [];
  for (const node of nodes.values()) (nodes.get(node.parentId)?.children ?? roots).push(node);
  for (const node of nodes.values()) node.children.sort(byName);
  return roots.sort(byName);
}

export class TaxonomyModel extends EventTarget {
  #api;
  #store;
  #logger;

  constructor({ api, store, logger }) {
    super();
    this.#api = api;
    this.#store = store;
    this.#logger = logger;
  }

  /** @returns {Promise<{tree: object[], offline: boolean}>} */
  async loadLists() {
    let lists;
    try {
      const { data } = await this.#api.request('GET', '/lists');
      lists = data.lists.map(({ id, name, icon, parentId, type }) => ({
        id, name, icon: icon ?? null, parentId: parentId ?? null, type,
      }));
    } catch (err) {
      if (!isTransient(err)) throw err;
      this.#logger.debug('lists.offline', { error: err.name });
      return { tree: buildListTree(await this.#store.get(KEYS.lists, [])), offline: true };
    }
    await this.#store.set(KEYS.lists, lists);
    return { tree: buildListTree(lists), offline: false };
  }

  /** @returns {Promise<{tags: object[], offline: boolean}>} */
  async loadTags() {
    const tags = [];
    const seen = new Set();
    let cursor = null;
    try {
      do {
        const { data } = await this.#api.request('GET', '/tags', { query: { sort: 'name', limit: 100, cursor } });
        for (const { id, name, numBookmarks } of data.tags) tags.push({ id, name, numBookmarks: numBookmarks ?? 0 });
        cursor = data.nextCursor ?? null;
        if (seen.has(cursor)) break; // a server that repeats its cursor would loop forever
        seen.add(cursor);
      } while (cursor);
    } catch (err) {
      if (!isTransient(err)) throw err;
      this.#logger.debug('tags.offline', { error: err.name });
      return { tags: await this.#store.get(KEYS.tags, []), offline: true };
    }
    await this.#store.set(KEYS.tags, tags);
    return { tags, offline: false };
  }
}
