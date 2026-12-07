// Settings form: server address, API key (with show/hide), log level, default view.
// Events: 'test' and 'save', both with the current form values.

import { emit } from '../dom.js';
import { t } from '../../core/i18n.js';

export class SettingsForm extends EventTarget {
  constructor(form) {
    super();
    this.form = form;
    this.key = form.elements.apiKey;
    this.reveal = form.querySelector('[data-action="reveal"]');

    this.reveal.addEventListener('click', () => this.#setRevealed(this.key.type === 'password'));
    form.querySelector('[data-action="test"]').addEventListener('click', () => emit(this, 'test', this.values()));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      emit(this, 'save', this.values());
    });
  }

  fill({ address, apiKey, logLevel, viewMode }) {
    const { elements } = this.form;
    elements.address.value = address;
    elements.apiKey.value = apiKey;
    elements.logLevel.value = logLevel;
    elements.viewMode.value = viewMode;
  }

  setViewMode(viewMode) {
    this.form.elements.viewMode.value = viewMode;
  }

  values() {
    const data = new FormData(this.form);
    return {
      address: String(data.get('address')).trim(),
      apiKey: String(data.get('apiKey')).trim(),
      logLevel: data.get('logLevel'),
      viewMode: data.get('viewMode'),
    };
  }

  /** Shows or clears the message under a field. */
  setError(field, text) {
    const message = this.form.querySelector(`[data-error-for="${field}"]`);
    message.textContent = text ?? '';
    message.hidden = !text;
    this.form.elements[field].toggleAttribute('aria-invalid', Boolean(text));
  }

  /** @param {'test' | 'save'} which @param {{text: string, tone?: 'error'} | null} result */
  showResult(which, result) {
    const el = this.form.querySelector(`[data-result="${which}"]`);
    el.className = `result${result?.tone ? ` tone-${result.tone}` : ''}`;
    el.textContent = result?.text ?? '';
  }

  setBusy(which, busy) {
    const button = which === 'test' ? this.form.querySelector('[data-action="test"]') : this.form.querySelector('[type="submit"]');
    button.disabled = busy;
  }

  #setRevealed(show) {
    const label = show ? t('optionsHideKey') : t('optionsShowKey');
    this.key.type = show ? 'text' : 'password';
    this.reveal.setAttribute('aria-pressed', String(show));
    this.reveal.title = label;
    this.reveal.setAttribute('aria-label', label);
    this.reveal.querySelector('use').setAttribute('href', show ? '#i-eye-off' : '#i-eye');
  }
}
