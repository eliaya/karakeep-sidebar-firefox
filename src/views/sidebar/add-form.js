// The add-bookmark panel: add the current tab, or a typed URL and title.
// Events: 'add-current', 'add-manual' {url, title}, 'close'.

import { emit } from '../dom.js';

export class AddForm extends EventTarget {
  constructor(panel) {
    super();
    this.panel = panel;
    this.form = panel.querySelector('form');
    this.result = panel.querySelector('.result');
    this.currentButton = panel.querySelector('[data-action="add-current"]');

    this.currentButton.addEventListener('click', () => emit(this, 'add-current'));
    this.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = new FormData(this.form);
      emit(this, 'add-manual', { url: String(data.get('url')).trim(), title: String(data.get('title')).trim() });
    });
    panel.querySelector('[data-action="cancel"]').addEventListener('click', () => emit(this, 'close'));
    panel.addEventListener('keydown', (e) => e.key === 'Escape' && emit(this, 'close'));
  }

  get open() {
    return !this.panel.hidden;
  }

  setOpen(open) {
    this.panel.hidden = !open;
    if (open) this.currentButton.focus();
    else this.showResult(null);
  }

  setBusy(busy) {
    for (const button of this.panel.querySelectorAll('button')) button.disabled = busy;
  }

  /** @param {{text: string, tone?: 'error'} | null} result */
  showResult(result) {
    this.result.className = `result${result?.tone ? ` tone-${result.tone}` : ''}`;
    this.result.textContent = result?.text ?? '';
  }

  clearManual() {
    this.form.reset();
  }
}
