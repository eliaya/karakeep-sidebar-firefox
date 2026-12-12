// Bookmarks as a List (two-line rows) or a Grid (16:10 thumbnails), plus empty and error messages.
// Items arrive with `href` already vetted by the controller; images are vetted here.
// Events: 'open' {bookmark, newTab}, 'more', 'retry' / 'remove' (clientId), 'delete' (id), 'command' (message action).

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

const CONFIRM_MS = 4000; // how long "Delete?" waits for the second click
const ARM_GUARD_MS = 400; // a double-click must not confirm

/** A row's delete button at rest ("x") or asking to confirm ("Delete?"). */
function setArmed(button, b, armed) {
  const label = armed ? t('sidebarDeleteConfirm') : t('sidebarDelete');
  button.classList.toggle('armed', armed);
  button.replaceChildren(armed ? label : icon('close'));
  button.title = label;
  button.setAttribute('aria-label', t('sidebarActionOnBookmark', [label, titleOf(b)]));
}

export class BookmarkList extends EventTarget {
  #items = [];
  #mode = 'list';
  #hasMore = false;
  #links = new WeakMap();
  #refocus = null; // id whose delete button had focus when the delete was sent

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

  /** Takes a deleted bookmark's row out in place, so the scroll position stays. Returns how many items are left. */
  remove(id) {
    this.#items = this.#items.filter((b) => b.id !== id);
    const li = this.#itemOf(id);
    if (li) {
      if (this.#refocus === id) (li.nextElementSibling ?? li.previousElementSibling)?.querySelector('a[href], button')?.focus();
      li.remove();
      this.#observe(); // a shorter list may bring the sentinel into view
    }
    return this.#items.length;
  }

  /** Puts the "x" back on a row whose delete failed. */
  deleteFailed(id) {
    const li = this.#itemOf(id);
    const button = li?.querySelector('.delete');
    if (!button) return;
    button.disabled = false;
    setArmed(button, this.#links.get(li.firstElementChild), false);
    if (this.#refocus === id) button.focus();
  }

  #itemOf(id) {
    return [...this.container.querySelectorAll('.items > .item')].find((li) => this.#links.get(li.firstElementChild)?.id === id);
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
    return h('li', { class: 'item' }, link, b.failed && this.#actions(b),
      this.#mode === 'list' && !b.pending && h('span', { class: 'actions' }, this.#deleteButton(b)));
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

  /** "x", then "Delete?"; a second click within CONFIRM_MS emits 'delete'. Waiting, pointing or tabbing away undoes it. */
  #deleteButton(b) {
    let timer;
    let armedAt = 0;
    const button = h('button', { type: 'button', class: 'icon-button delete' });
    const arm = (armed) => {
      clearTimeout(timer);
      setArmed(button, b, armed);
      if (armed) {
        armedAt = performance.now();
        timer = setTimeout(disarm, CONFIRM_MS);
      }
    };
    // Only "Delete?" goes back: a disabled button is waiting for the server and must stay disabled.
    const disarm = () => button.classList.contains('armed') && !button.disabled && arm(false);
    button.addEventListener('click', () => {
      if (!button.classList.contains('armed')) return arm(true);
      if (performance.now() - armedAt < ARM_GUARD_MS) return;
      clearTimeout(timer);
      this.#refocus = document.activeElement === button ? b.id : null;
      button.disabled = true; // until the controller calls remove() or deleteFailed()
      emit(this, 'delete', b.id);
    });
    // Touch and pen send pointerleave after every tap, before the click; only a mouse really leaves.
    button.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && disarm());
    button.addEventListener('blur', disarm);
    arm(false);
    return button;
  }
}
