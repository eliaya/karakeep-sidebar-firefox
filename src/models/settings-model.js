// User settings in storage.local, plus the "test connection" probe the options page uses.

import { KEYS } from '../core/store.js';
import { createApiClient, normalizeAddress } from './api-client.js';

export const DEFAULT_SETTINGS = Object.freeze({ address: '', apiKey: '', logLevel: 'info', viewMode: 'list' });

const ENUMS = { logLevel: ['info', 'debug'], viewMode: ['list', 'grid'] };

export class SettingsModel extends EventTarget {
  #store;
  #logger;
  #fetch;

  /** @param {{store: object, logger: object, fetch?: typeof fetch}} deps fetch is only used by testConnection. */
  constructor({ store, logger, fetch }) {
    super();
    this.#store = store;
    this.#logger = logger;
    this.#fetch = fetch;
  }

  async load() {
    return { ...DEFAULT_SETTINGS, ...(await this.#store.get(KEYS.settings, {})) };
  }

  /** @param {Partial<typeof DEFAULT_SETTINGS>} patch @returns the full settings after the change */
  async save(patch) {
    const clean = {};
    for (const [key, value] of Object.entries(patch ?? {})) {
      if (!Object.hasOwn(DEFAULT_SETTINGS, key)) throw new TypeError(`Unknown setting: ${key}`);
      if (ENUMS[key] && !ENUMS[key].includes(value)) throw new TypeError(`Invalid value for ${key}: ${value}`);
      if (key === 'address') clean.address = String(value ?? '').trim() && normalizeAddress(value);
      else if (key === 'apiKey') clean.apiKey = String(value ?? '').trim();
      else clean[key] = value;
    }

    let before;
    const settings = await this.#store.update(KEYS.settings, {}, (stored) => {
      before = { ...DEFAULT_SETTINGS, ...stored };
      return { ...before, ...clean };
    });
    const changed = Object.keys(clean).filter((key) => before[key] !== settings[key]);
    if (!changed.length) return settings;

    this.#logger.setLevel(settings.logLevel);
    const { address, logLevel, viewMode } = settings;
    this.#logger.audit('settings.change', { changed, address, logLevel, viewMode }); // never the key itself
    this.dispatchEvent(new CustomEvent('change', { detail: { settings, changed } }));
    return settings;
  }

  /**
   * Probes GET /users/me. `draft` overrides stored values so the options page can test before saving.
   * Rethrows the original error: the UI needs its class (UnauthorizedError means "check the API key").
   */
  async testConnection(draft = {}) {
    // The api client normalizes the address itself; a bad draft address surfaces as ConfigError below.
    const getConfig = async () => {
      const config = { ...(await this.load()), ...draft };
      return { ...config, apiKey: String(config.apiKey ?? '').trim() };
    };
    const api = createApiClient({ getConfig, fetch: this.#fetch, logger: this.#logger });
    try {
      const { data } = await api.request('GET', '/users/me');
      this.#logger.audit('settings.test-connection', { ok: true });
      return { ok: true, user: { id: data?.id ?? null, name: data?.name ?? null } };
    } catch (err) {
      const failure = { ok: false, error: err.name, status: err.status ?? null };
      this.#logger.audit('settings.test-connection', failure, 'warn');
      throw err;
    }
  }
}
