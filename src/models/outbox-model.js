// Offline "add bookmark" queue. Only the background page calls the mutating methods; pages just read.
// A POST can take seconds, so no state is held across it: every transition re-reads the stored state and
// finds its item by clientId. Replays are safe because POST /bookmarks answers 200 for a URL that already exists.

import { KEYS } from '../core/store.js';
import { ConfigError, HttpError, NetworkError, TimeoutError, UnauthorizedError, isTransient } from './api-client.js';

const MAX_BACKOFF_MS = 3_600_000;
const backoff = (attempts) => Math.min(60_000 * 2 ** (attempts - 1), MAX_BACKOFF_MS);
const blank = () => ({ items: [], paused: false });
const describe = (err) => ({ name: err.name, status: err.status ?? null, message: err.message });

export class OutboxModel extends EventTarget {
  #api;
  #store;
  #logger;
  #now;
  #flight = null;

  constructor({ api, store, logger, now = Date.now }) {
    super();
    this.#api = api;
    this.#store = store;
    this.#logger = logger;
    this.#now = now;
  }

  state() {
    return this.#store.get(KEYS.outbox, blank());
  }

  async list() {
    return (await this.state()).items;
  }

  /** Runs fn on the freshly stored state (it mutates in place); fn returns true when it changed something. */
  async #update(fn) {
    let changed = false;
    await this.#store.update(KEYS.outbox, blank(), (state) => {
      changed = fn(state);
      return state;
    });
    if (changed) this.dispatchEvent(new CustomEvent('change'));
    return changed;
  }

  /** Applies fn to the item with this clientId, if it is still queued. Returns whether it was. */
  #transition(clientId, fn) {
    return this.#update((state) => {
      const item = state.items.find((i) => i.clientId === clientId);
      if (item) fn(item);
      return Boolean(item);
    });
  }

  async enqueue({ url, title }) {
    let item;
    const added = await this.#update((state) => {
      item = state.items.find((i) => i.url === url && i.state !== 'failed');
      if (item) return false;
      item = {
        clientId: crypto.randomUUID(), url, title: title || null, createdAt: new Date(this.#now()).toISOString(),
        attempts: 0, state: 'pending', nextAttemptAt: 0, lastError: null,
      };
      state.items.push(item);
      return true;
    });
    if (added) this.#logger.audit('outbox.enqueue', { clientId: item.clientId, url });
    return item;
  }

  async retry(clientId) {
    const found = await this.#transition(clientId, (item) => {
      Object.assign(item, { state: 'pending', attempts: 0, nextAttemptAt: 0, lastError: null });
    });
    if (found) this.#logger.audit('outbox.retry', { clientId });
  }

  #drop(clientId) {
    return this.#update((state) => {
      const before = state.items.length;
      state.items = state.items.filter((i) => i.clientId !== clientId);
      return state.items.length < before;
    });
  }

  async remove(clientId) {
    if (await this.#drop(clientId)) this.#logger.audit('outbox.remove', { clientId });
  }

  async resume() {
    const wasPaused = await this.#update((state) => {
      const paused = state.paused;
      state.paused = false;
      return paused;
    });
    if (wasPaused) this.#logger.audit('outbox.resume');
  }

  /** Single-flight: concurrent callers share one run. @returns {Promise<{sent, failed, deferred, paused}>} */
  flush() {
    this.#flight ??= this.#run().finally(() => {
      this.#flight = null;
    });
    return this.#flight;
  }

  async #run() {
    const counts = { sent: 0, failed: 0, deferred: 0, paused: false };
    if ((await this.state()).paused) {
      this.#logger.debug('outbox.flush.skipped', { reason: 'paused' });
      return { ...counts, paused: true };
    }
    // Re-read on every pass so items enqueued, retried or removed during a POST are respected.
    // Every path that keeps looping leaves its item ineligible, so this ends.
    for (;;) {
      const now = this.#now();
      const item = (await this.list()).find((i) => i.state === 'pending' && i.nextAttemptAt <= now);
      if (!item) return counts;

      let res;
      try {
        const body = { type: 'link', url: item.url, ...(item.title && { title: item.title }), source: 'extension' };
        res = await this.#api.request('POST', '/bookmarks', { body });
      } catch (err) {
        if (await this.#handleError(item, err, counts)) continue;
        return counts;
      }
      await this.#drop(item.clientId);
      counts.sent++;
      this.#logger.audit('outbox.sent', {
        clientId: item.clientId, status: res.status, bookmarkId: res.data?.id ?? null, created: res.status === 201,
      });
    }
  }

  /** Records the failed attempt. Returns true when the next item may still be tried. */
  async #handleError(item, err, counts) {
    const { clientId } = item;
    if (err instanceof UnauthorizedError) {
      await this.#update((state) => {
        state.paused = true;
        return true;
      });
      counts.paused = true;
      this.#logger.audit('outbox.paused', { clientId, status: err.status }, 'warn');
      return false;
    }
    if (err instanceof ConfigError) {
      this.#logger.debug('outbox.flush.not-configured', { clientId });
      return false;
    }

    let attempts;
    let delayMs;
    const stamp = (target, retryable) => {
      target.attempts += 1;
      attempts = target.attempts;
      target.lastError = describe(err);
      if (retryable) {
        delayMs = err.retryAfterMs ?? backoff(attempts);
        target.nextAttemptAt = this.#now() + delayMs;
      }
    };

    if (err instanceof NetworkError || err instanceof TimeoutError) {
      // nextAttemptAt stays put: the item goes out as soon as the connection is back (the alarm paces retries).
      if (await this.#transition(clientId, (target) => stamp(target, false))) {
        counts.deferred++;
        this.#logger.audit('outbox.deferred', { clientId, attempts, error: err.name });
      }
      return false;
    }
    if (isTransient(err)) {
      if (await this.#transition(clientId, (target) => stamp(target, true))) {
        counts.deferred++;
        this.#logger.audit('outbox.retry-scheduled', { clientId, attempts, error: err.name, delayMs });
      }
      return false;
    }
    if (err instanceof HttpError) {
      const found = await this.#transition(clientId, (target) => {
        target.state = 'failed';
        target.lastError = describe(err);
      });
      if (found) {
        counts.failed++;
        this.#logger.audit('outbox.failed', { clientId, error: err.name, status: err.status }, 'warn');
      }
      return true;
    }
    this.#logger.error('outbox.flush.error', { clientId, error: err });
    return false;
  }
}
