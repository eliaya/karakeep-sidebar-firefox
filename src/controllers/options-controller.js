// Options page: settings form and log viewer wired to the settings model and the logger.

import { KEYS } from '../core/store.js';
import { debounce } from '../core/debounce.js';
import { t } from '../core/i18n.js';
import { errorText } from '../views/text.js';

export class OptionsController {
  /** @param {{browser, logger, settings, views: {form, logs}}} deps */
  constructor(deps) {
    Object.assign(this, deps);
  }

  async start() {
    const { form, logs } = this.views;
    const current = await this.settings.load();
    this.logger.setLevel(current.logLevel);
    form.fill(current);
    form.addEventListener('save', (e) => this.#save(e.detail));
    form.addEventListener('test', (e) => this.#test(e.detail));
    logs.addEventListener('filter', () => this.#refreshLogs());
    logs.addEventListener('export', () => this.#export());
    logs.addEventListener('clear', () => this.#clear());
    const refreshSoon = debounce(() => this.#refreshLogs(), 1000);
    this.browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[KEYS.logs]) refreshSoon(); // only the key name; the arrays are large
      // The sidebar's List/Grid button saves viewMode; keep the radio current so saving here does not undo it.
      const viewMode = changes[KEYS.settings]?.newValue?.viewMode;
      if (viewMode) form.setViewMode(viewMode);
    });
    await this.#refreshLogs();
  }

  async #save(values) {
    const { form } = this.views;
    form.setError('address', null);
    form.showResult('save', null);
    form.setBusy('save', true);
    try {
      form.fill(await this.settings.save(values)); // shows the normalized address
      form.showResult('save', { text: t('optionsSaved') });
    } catch (err) {
      if (err.name === 'ConfigError') form.setError('address', t('optionsAddressInvalid'));
      else form.showResult('save', { tone: 'error', text: errorText(err) });
    } finally {
      form.setBusy('save', false);
    }
  }

  async #test({ address, apiKey }) {
    const { form } = this.views;
    form.showResult('test', { text: t('optionsTesting') });
    form.setBusy('test', true);
    try {
      const { user } = await this.settings.testConnection({ address, apiKey });
      form.showResult('test', { text: user.name ? t('optionsTestOkNamed', String(user.name)) : t('optionsTestOk') });
    } catch (err) {
      let text = errorText(err);
      if (err.name === 'UnauthorizedError') text = t('optionsTestUnauthorized');
      if (err.name === 'ConfigError') text = t('optionsTestNeedsConfig');
      form.showResult('test', { tone: 'error', text });
    } finally {
      form.setBusy('test', false);
    }
  }

  async #refreshLogs() {
    const entries = await this.logger.query(this.views.logs.filter());
    this.views.logs.render(entries.reverse());
  }

  async #export() {
    const json = await this.logger.exportJson();
    this.views.logs.download(json, `sidebar-for-karakeep-logs-${new Date().toISOString().slice(0, 10)}.json`);
    await this.#refreshLogs();
  }

  async #clear() {
    await this.logger.clear();
    await this.#refreshLogs();
  }
}
