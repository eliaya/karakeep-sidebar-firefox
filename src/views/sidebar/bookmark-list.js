// Bookmarks as a List (two-line rows) or a Grid (16:10 thumbnails), plus empty and error messages.
// Items arrive with `href` already vetted by the controller; images are vetted here.
// Events: 'open' {bookmark, newTab}, 'more', 'retry' / 'remove' (clientId), 'command' (message action).

import { h, icon, image, emit } from '../dom.js';
import { httpUrl, hostOf } from '../../core/url.js';
import { t } from '../../core/i18n.js';

const typeLabel = (type) => ({ text: t('sidebarTypeNote'), asset: t('sidebarTypeFile') })[type];

const titleOf = (b) => b.title || b.url || t('sidebarUntitled');
const fallbackIcon = (b) => () => icon(b.type === 'link' ? 'page' : 'note');
const favicon = (b) => image(httpUrl(b.favicon), 'favicon', fallbackIcon(b));

function stateLabel(b) {
  if (!b.pending) return null;
  return b.failed
    ? h('span', { class: 'state tone-error' }, icon('alert'), t('sidebarStateFailed'))
    : h('span', { class: 'state' }, icon('clock'), t('sidebarStatePending'));
}

export class BookmarkList extends EventTarget {
  #items = [];
  #mode = 'list';
  #hasMore = false;
  #links = new WeakMap();

  constructor(container, scroller) {
    super();
    this.container = container;
    this.sentinel = h('div', { class: 'sentinel' });
    this.observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) emit(this, 'more');
    }, { root: scroller, rootMargin: '0px 0px 300px 0px' });

    const open = (e, newTab) => {
      const link = e.target.closest('a[href]');
      if (!this.#links.has(link)) return;
      e.preventDefault(); // the sidebar must never navigate itself
      emit(this, 'open', { bookmark: this.#links.get(link), newTab });
    };
    container.addEventListener('click', (e) => open(e, e.ctrlKey || e.metaKey));
    container.addEventListener('auxclick', (e) => e.button === 1 && open(e, true));
    container.addEventListener('mousedown', (e) => e.button === 1 && e.target.closest('a[href]') && e.preventDefault());
  }

  show(items, { mode = this.#mode, hasMore = false } = {}) {
    this.#items = items;
    this.#mode = mode;
    this.#hasMore = hasMore;
    this.#render();
  }

  append(items, { hasMore = false } = {}) {
    this.#items.push(...items);
    this.#hasMore = hasMore;
    this.container.querySelector('.items')?.append(...items.map((b) => this.#item(b)));
    this.#observe();
  }

  setMode(mode) {
    this.#mode = mode;
    if (this.container.querySelector('.items')) this.#render();
  }

  /** Replaces the content with a centred message and an optional button. */
  message({ title = null, text, action = null }) {
    this.observer.unobserve(this.sentinel);
    this.container.replaceChildren(h('div', { class: 'message' },
      title && h('p', { class: 'title' }, title),
      h('p', {}, text),
      action && h('button', { type: 'button', class: 'primary', onclick: () => emit(this, 'command', action.command) }, action.label),
    ));
  }

  #render() {
    const list = h('ul', { class: `items ${this.#mode}` }, this.#items.map((b) => this.#item(b)));
    this.container.replaceChildren(list, this.sentinel);
    this.#observe();
  }

  /** Re-observing makes the observer report again even if the sentinel never left the viewport. */
  #observe() {
    this.observer.unobserve(this.sentinel);
    if (this.#hasMore) this.observer.observe(this.sentinel);
  }

  #item(b) {
    const link = this.#mode === 'grid' ? this.#tile(b) : this.#row(b);
    this.#links.set(link, b);
    return h('li', { class: 'item' }, link, b.failed && this.#actions(b));
  }

  #row(b) {
    const where = hostOf(b.url) || typeLabel(b.type) || '';
    const tags = b.tags.map((tag) => `#${tag.name}`).join(' ');
    return h(b.href ? 'a' : 'div', { class: 'item-link', href: b.href, title: [titleOf(b), b.url].filter(Boolean).join('\n') },
      favicon(b),
      h('span', { class: 'item-title' }, titleOf(b)),
      h('span', { class: 'item-meta' }, stateLabel(b), where && h('span', { class: 'domain' }, where), tags && h('span', { class: 'tags' }, tags)),
    );
  }

  #tile(b) {
    return h(b.href ? 'a' : 'div', { class: 'tile-link', href: b.href, title: [titleOf(b), b.url].filter(Boolean).join('\n') },
      h('span', { class: 'thumb' }, image(httpUrl(b.imageUrl), 'cover', () => favicon(b))),
      h('span', { class: 'tile-title' }, titleOf(b)),
      b.pending && h('span', { class: 'item-meta' }, stateLabel(b)),
    );
  }

  #actions(b) {
    const button = (name, label, event) => h('button', {
      type: 'button', class: 'icon-button', title: label, 'aria-label': t('sidebarActionOnBookmark', [label, titleOf(b)]),
      onclick: () => emit(this, event, b.clientId),
    }, icon(name));
    return h('span', { class: 'actions' }, button('retry', t('commonRetry'), 'retry'), button('delete', t('sidebarDelete'), 'remove'));
  }
}
