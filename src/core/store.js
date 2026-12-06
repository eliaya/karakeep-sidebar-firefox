// Thin wrapper over storage.local. The backend is injected so tests can use a fake.

export const KEYS = Object.freeze({
  settings: 'settings',
  logs: 'logs',
  bookmarks: 'bookmarks', // { [id]: slim bookmark }
  scopes: 'scopes', // { [scopeKey]: [bookmark ids in display order] }
  lists: 'lists',
  tags: 'tags',
  outbox: 'outbox', // { items, paused } — written only by the background page
  lastSync: 'lastSync', // { at, count } of the last complete sync-all
});

/** @param {{get: Function, set: Function, remove: Function}} [backend] */
export function createStore(backend = globalThis.browser?.storage?.local) {
  let chain = Promise.resolve();
  return {
    async get(key, fallback) {
      const result = await backend.get(key);
      return result[key] ?? fallback;
    },
    set: (key, value) => backend.set({ [key]: value }),
    remove: (key) => backend.remove(key),
    /**
     * Read-modify-write, serialized with every other update() on this store, so updates made in the
     * same page never overwrite each other. fn(current) returns the next value; it must not call update().
     * Other extension pages are not covered: keep one writer per key across pages.
     */
    update(key, fallback, fn) {
      const run = chain.then(async () => {
        const next = await fn(await this.get(key, fallback));
        await backend.set({ [key]: next });
        return next;
      });
      chain = run.catch(() => {});
      return run;
    },
  };
}
