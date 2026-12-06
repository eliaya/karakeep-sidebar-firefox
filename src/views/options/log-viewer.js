// Log viewer: level/category filters, newest first, 100 rows at a time, export and an in-page clear confirmation.
// Events: 'filter' {level, category}, 'export', 'clear'.

import { h, emit } from '../dom.js';
import { formatLogTime } from '../text.js';

const PAGE = 100;
const LEVEL_LABEL = { debug: '除錯', info: '資訊', warn: '警告', error: '錯誤' };
const CATEGORY_LABEL = { debug: '除錯', audit: '稽核' };

export class LogViewer extends EventTarget {
  #entries = [];
  #shown = PAGE;

  constructor(root) {
    super();
    const $ = (selector) => root.querySelector(selector);
    this.level = $('select[name="level"]');
    this.category = $('select[name="category"]');
    this.list = $('.log-list');
    this.summary = $('.log-summary');
    this.more = $('[data-action="more"]');
    this.clearButton = $('[data-action="clear"]');
    this.confirm = $('.confirm');

    const refilter = () => {
      this.#shown = PAGE;
      emit(this, 'filter', this.filter());
    };
    this.level.addEventListener('change', refilter);
    this.category.addEventListener('change', refilter);
    this.more.addEventListener('click', () => {
      this.#shown += PAGE;
      this.#render();
    });
    $('[data-action="export"]').addEventListener('click', () => emit(this, 'export'));
    this.clearButton.addEventListener('click', () => this.#confirming(true));
    $('[data-action="cancel-clear"]').addEventListener('click', () => this.#confirming(false));
    $('[data-action="confirm-clear"]').addEventListener('click', () => {
      this.#confirming(false);
      emit(this, 'clear');
    });
  }

  filter() {
    return { level: this.level.value || undefined, category: this.category.value || undefined };
  }

  /** @param {object[]} entries newest first */
  render(entries) {
    this.#entries = entries;
    this.#render();
  }

  /** Saves text as a file through a temporary link; no downloads permission needed. */
  download(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = h('a', { href: url, download: filename, hidden: true });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  #render() {
    const shown = this.#entries.slice(0, this.#shown);
    this.list.replaceChildren(...shown.map((e) => h('li', { class: 'log-entry' },
      h('div', { class: 'log-head' },
        h('time', { datetime: e.ts }, formatLogTime(e.ts)),
        h('span', { class: `log-level level-${e.level}` }, LEVEL_LABEL[e.level] ?? e.level),
        h('span', { class: 'log-category' }, CATEGORY_LABEL[e.category] ?? e.category),
        h('span', { class: 'log-event' }, e.event)),
      e.data != null && h('pre', { class: 'log-data' }, JSON.stringify(e.data)),
    )));
    const total = this.#entries.length;
    this.summary.textContent = total ? `共 ${total} 筆，顯示最新的 ${shown.length} 筆。` : '沒有符合條件的日誌。';
    this.more.hidden = shown.length >= total;
  }

  #confirming(on) {
    this.confirm.hidden = !on;
    this.clearButton.hidden = on;
    (on ? this.confirm.querySelector('[data-action="cancel-clear"]') : this.clearButton).focus();
  }
}
