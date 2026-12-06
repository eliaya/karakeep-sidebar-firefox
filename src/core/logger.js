// Debug and audit log: ring buffer in storage.local, mirrored to the console.
// Every entry passes through redact(), so API keys and Authorization headers never reach storage.

import { KEYS } from './store.js';

export const LEVELS = Object.freeze(['debug', 'info', 'warn', 'error']);
export const CATEGORIES = Object.freeze(['debug', 'audit']);
export const MAX_ENTRIES = 2000;

const SECRET_KEY = /api[-_]?key|authorization|token|secret|password|cookie/i;
const BEARER = /Bearer\s+[^\s"',;]+/gi;
const REDACTED = '[REDACTED]';

/** Deep copy with secret-looking keys masked and Bearer values scrubbed from strings. */
export function redact(value, seen = new WeakSet()) {
  if (typeof value === 'string') return value.replace(BEARER, `Bearer ${REDACTED}`);
  if (typeof value === 'function') return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  const source = value instanceof Error ? { name: value.name, message: value.message, ...value } : value;
  const out = {};
  for (const [k, v] of Object.entries(source)) out[k] = SECRET_KEY.test(k) ? REDACTED : redact(v, seen);
  return out;
}

/**
 * @param {{store?: ReturnType<import('./store.js').createStore>, level?: string,
 *   console?: Console, now?: () => Date}} [deps]
 */
export function createLogger({ store, level = 'info', console: out = globalThis.console, now = () => new Date() } = {}) {
  let threshold = LEVELS.indexOf(level);
  let queue = [];
  let draining = null;

  // shortcut: read-modify-write per context; two contexts writing in the same instant can drop an entry.
  // Upgrade to background-only persistence if audit completeness ever matters.
  async function drain() {
    try {
      while (queue.length) {
        const batch = queue;
        queue = [];
        const logs = await store.get(KEYS.logs, []);
        logs.push(...batch);
        await store.set(KEYS.logs, logs.slice(-MAX_ENTRIES));
      }
    } catch (err) {
      queue = [];
      out?.error?.('[karakeep] log write failed', err?.message);
    } finally {
      draining = null;
    }
  }

  function write(lvl, category, event, data) {
    const entry = { id: crypto.randomUUID(), ts: now().toISOString(), level: lvl, category, event, data: redact(data) ?? null };
    out?.[lvl]?.(`[karakeep] ${category} ${event}`, entry.data);
    if (store) {
      queue.push(entry);
      draining ??= drain();
    }
    return entry;
  }

  const log = (lvl) => (event, data) => (LEVELS.indexOf(lvl) >= threshold ? write(lvl, 'debug', event, data) : null);

  const logger = {
    debug: log('debug'),
    info: log('info'),
    warn: log('warn'),
    error: log('error'),
    /** Audit entries ignore the level threshold. */
    audit: (event, data, lvl = 'info') => write(lvl, 'audit', event, data),

    setLevel(lvl) {
      if (!LEVELS.includes(lvl)) throw new TypeError(`Unknown log level: ${lvl}`);
      threshold = LEVELS.indexOf(lvl);
    },

    /** @param {{level?: string, category?: string, since?: string}} [filter] level is a minimum. */
    async query({ level: min, category, since } = {}) {
      await draining;
      const floor = min ? LEVELS.indexOf(min) : 0;
      const logs = await store.get(KEYS.logs, []);
      return logs.filter(
        (e) => LEVELS.indexOf(e.level) >= floor && (!category || e.category === category) && (!since || e.ts >= since),
      );
    },

    async exportJson() {
      const entries = await logger.query();
      logger.audit('logs.export', { count: entries.length });
      return JSON.stringify(entries, null, 2);
    },

    async clear() {
      await draining;
      const count = (await store.get(KEYS.logs, [])).length;
      await store.set(KEYS.logs, []);
      logger.audit('logs.clear', { count });
      await draining;
    },
  };
  return logger;
}
