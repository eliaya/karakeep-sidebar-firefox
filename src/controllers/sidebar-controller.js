// Sidebar: wires the views to the models. This page never writes the outbox: adding, retrying, deleting,
// flushing and sync-all are messages to the background page, which owns those writes.

import { KEYS } from '../core/store.js';
import { MSG } from '../core/messages.js';
import { debounce } from '../core/debounce.js';
import { httpUrl } from '../core/url.js';
import { t } from '../core/i18n.js';
import { openUrl } from '../models/bookmark-model.js';
import { statusLines } from '../views/sidebar/status-bar.js';
import { errorText } from '../views/text.js';
import { initialNav, navigate, screenOf, currentTab } from './sidebar-state.js';

const SEARCH_DELAY_MS = 300;

export class SidebarController {
  #nav = initialNav;
  #settings;
  #outbox = { items: [], paused: false };
  #lastSync = null;
  #offline = false;
  #error = null; // shown in the status bar until the next navigation or retry
  #notice = null;
  #cursor = null;
  #gen = 0; // bumped on every reload, so late answers for an old scope or query are dropped
  #loadingMore = false;

  /** @param {{browser, store, logger, settings, bookmarks, taxonomy, outbox, views}} deps */
  constructor(deps) {
    Object.assign(this, deps);
  }

  async start() {
    this.#wire();
    const [settings, outbox, lastSync] = await Promise.all([
      this.settings.load(), this.outbox.state(), this.store.get(KEYS.lastSync, null),
    ]);
    this.#settings = settings;
    this.#outbox = outbox;
    this.#lastSync = lastSync;
    this.logger.setLevel(settings.logLevel);
    this.views.toolbar.setViewMode(settings.viewMode);
    this.#refreshStatus();
    await this.#reload();
    if (this.#configured) this.#send(MSG.FLUSH_OUTBOX).catch(() => {}); // sidebar opened: send what is queued
  }

  get #configured() {
    return Boolean(this.#settings.address && this.#settings.apiKey);
  }

  #wire() {
    const { toolbar, addForm, nav, status, list, picker } = this.views;
    const search = debounce((text) => this.#go({ type: 'search', query: text }), SEARCH_DELAY_MS);
    const command = (e) => this.#command(e.detail);

    toolbar.addEventListener('search', (e) => search(e.detail));
    toolbar.addEventListener('toggle-add', () => this.#setAddOpen(!addForm.open));
    toolbar.addEventListener('toggle-view', () => this.#toggleView());
    toolbar.addEventListener('command', command);
    status.addEventListener('command', command);
    list.addEventListener('command', command);
    nav.addEventListener('select', (e) => {
      search.cancel();
      toolbar.clearSearch();
      this.#go({ type: 'scope', kind: e.detail });
    });
    nav.addEventListener('back', () => this.#go({ type: 'back' }));
    picker.addEventListener('pick', (e) => this.#go({ type: 'pick', ...e.detail }));
    list.addEventListener('open', (e) => this.#open(e.detail));
    list.addEventListener('more', () => this.#loadMore());
    list.addEventListener('retry', (e) => this.#outboxAction(MSG.OUTBOX_RETRY, e.detail));
    list.addEventListener('remove', (e) => this.#outboxAction(MSG.OUTBOX_REMOVE, e.detail));
    list.addEventListener('delete', (e) => this.#delete(e.detail));
    addForm.addEventListener('add-current', () => this.#addCurrentTab());
    addForm.addEventListener('add-manual', (e) => this.#add(e.detail, () => addForm.clearManual()));
    addForm.addEventListener('close', () => this.#setAddOpen(false));
    this.browser.storage.onChanged.addListener((changes, area) => this.#onStorage(changes, area));
    globalThis.addEventListener('online', () => {
      this.#send(MSG.FLUSH_OUTBOX).catch(() => {});
      if (this.#offline) this.#reload();
    });
  }

  #go(action) {
    this.#nav = navigate(this.#nav, action);
    this.#notice = null;
    this.#error = null;
    this.#refreshStatus();
    this.#reload();
  }

  async #reload() {
    const { toolbar, nav, list } = this.views;
    const gen = ++this.#gen;
    const screen = screenOf(this.#nav);
    toolbar.setConfigured(this.#configured);
    nav.setCurrent(currentTab(this.#nav));
    nav.setCrumb(screen === 'bookmarks' ? this.#nav.crumb : null);
    if (!this.#configured) {
      list.message({
        title: t('sidebarNotConnectedTitle'), text: t('sidebarNotConnectedText'),
        action: { label: t('commonOpenSettings'), command: 'options' },
      });
      return;
    }
    const slow = setTimeout(() => gen === this.#gen && list.message({ text: t('sidebarLoading') }), 300);
    try {
      if (screen === 'picker') await this.#loadPicker(gen);
      else await this.#loadFirst(gen);
    } catch (err) {
      if (gen !== this.#gen) return;
      this.#showError(err); // the status bar says why and offers the fix
      const failed = screen !== 'picker' ? t('sidebarLoadFailedBookmarks')
        : this.#nav.picking === 'lists' ? t('sidebarLoadFailedLists') : t('sidebarLoadFailedTags');
      list.message({ text: failed });
    } finally {
      clearTimeout(slow);
    }
  }

  async #loadFirst(gen) {
    const { query, scope } = this.#nav;
    const res = query ? await this.bookmarks.search(query) : await this.bookmarks.loadPage(scope);
    if (gen !== this.#gen) return;
    this.#setOffline(res.offline);
    this.#cursor = res.nextCursor;
    if (res.items.length) {
      this.views.list.show(this.#decorate(res.items), { mode: this.#settings.viewMode, hasMore: Boolean(res.nextCursor) });
    } else if (query) {
      this.views.list.message({ text: res.offline ? t('sidebarNoMatchOffline', query) : t('sidebarNoMatch', query) });
    } else {
      this.views.list.message({ text: res.offline ? t('sidebarEmptyOffline') : t('sidebarEmpty') });
    }
  }

  async #loadPicker(gen) {
    const lists = this.#nav.picking === 'lists';
    const res = lists ? await this.taxonomy.loadLists() : await this.taxonomy.loadTags();
    if (gen !== this.#gen) return;
    this.#setOffline(res.offline);
    const entries = lists ? res.tree : res.tags;
    if (entries.length) {
      if (lists) this.views.picker.showLists(res.tree);
      else this.views.picker.showTags(res.tags);
      return;
    }
    const empty = lists
      ? (res.offline ? t('sidebarNoListsOffline') : t('sidebarNoLists'))
      : (res.offline ? t('sidebarNoTagsOffline') : t('sidebarNoTags'));
    this.views.list.message({ text: empty });
  }

  async #loadMore() {
    if (!this.#cursor || this.#loadingMore) return;
    const gen = this.#gen;
    const { query, scope } = this.#nav;
    this.#loadingMore = true;
    try {
      const options = { cursor: this.#cursor };
      const res = query ? await this.bookmarks.search(query, options) : await this.bookmarks.loadPage(scope, options);
      if (gen !== this.#gen) return;
      this.#setOffline(res.offline);
      this.#cursor = res.nextCursor;
      this.views.list.append(this.#decorate(res.items), { hasMore: Boolean(res.nextCursor) });
    } catch (err) {
      if (gen === this.#gen) this.#showError(err);
    } finally {
      this.#loadingMore = false;
    }
  }

  /** Adds the vetted href each item opens: an http(s) URL or the Karakeep preview page, never anything else. */
  #decorate(items) {
    return items.map((b) => ({ ...b, href: openUrl(b, this.#settings.address) }));
  }

  async #open({ bookmark, newTab }) {
    const url = bookmark.href;
    if (!url) return;
    try {
      if (newTab) await this.browser.tabs.create({ url, active: false });
      else await this.browser.tabs.update({ url });
      this.logger.audit('bookmark.open', { id: bookmark.id, url, newTab });
    } catch (error) {
      this.logger.warn('bookmark.open.failed', { id: bookmark.id, error });
    }
  }

  #toggleView() {
    const viewMode = this.#settings.viewMode === 'grid' ? 'list' : 'grid';
    this.#applyViewMode(viewMode);
    this.settings.save({ viewMode }).catch((error) => this.logger.warn('settings.view-mode.failed', { error }));
  }

  #applyViewMode(viewMode) {
    this.#settings = { ...this.#settings, viewMode };
    this.views.toolbar.setViewMode(viewMode);
    this.views.list.setMode(viewMode);
  }

  #setAddOpen(open) {
    this.views.addForm.setOpen(open);
    this.views.toolbar.setAddOpen(open);
    if (!open) this.views.toolbar.addButton.focus();
  }

  async #addCurrentTab() {
    const [tab] = await this.browser.tabs.query({ active: true, currentWindow: true });
    if (!httpUrl(tab?.url)) {
      this.views.addForm.showResult({ tone: 'error', text: t('sidebarAddNotWeb') });
      return;
    }
    await this.#add({ url: tab.url, title: tab.title });
  }

  async #add({ url, title }, onDone) {
    const { addForm } = this.views;
    addForm.setBusy(true);
    addForm.showResult({ text: t('sidebarAdding') });
    try {
      const result = await this.#send(MSG.ADD_BOOKMARK, { url, title });
      let text = t('sidebarAddQueued');
      if (result.state === 'sent') text = result.created ? t('sidebarAddDone') : t('sidebarAddExists');
      addForm.showResult({ text });
      onDone?.();
      if (result.state === 'sent' && screenOf(this.#nav) === 'bookmarks' && this.#nav.scope.kind === 'all') this.#reload();
    } catch (err) {
      addForm.showResult({ tone: 'error', text: errorText(err) });
    } finally {
      addForm.setBusy(false);
    }
  }

  #outboxAction(type, clientId) {
    this.#send(type, { clientId }).catch((err) => this.#showError(err));
  }

  async #delete(id) {
    const { list } = this.views;
    try {
      await this.#send(MSG.DELETE_BOOKMARK, { id });
    } catch (err) {
      list.deleteFailed(id);
      this.#showError(err);
      return;
    }
    if (list.remove(id) === 0) this.#reload(); // last row gone: reload shows the next page or the empty message
  }

  async #command(name) {
    switch (name) {
      case 'options':
        return this.browser.runtime.openOptionsPage();
      case 'open-karakeep': {
        const url = httpUrl(this.#settings.address);
        return url && this.browser.tabs.create({ url });
      }
      case 'retry-load':
        this.#error = null;
        this.#refreshStatus();
        return this.#reload();
      case 'sync':
        return this.#syncAll();
      default:
        return undefined;
    }
  }

  async #syncAll() {
    this.#error = null;
    this.#notice = t('sidebarSyncing');
    this.#refreshStatus();
    try {
      const { count } = await this.#send(MSG.SYNC_ALL);
      this.#notice = t('sidebarSynced', String(count));
      this.#refreshStatus();
      this.#reload();
    } catch (err) {
      this.#notice = null;
      this.#showError(err);
    }
  }

  #onStorage(changes, area) {
    // Look only at the keys this page uses: the logs key changes constantly and is large.
    if (area !== 'local') return;
    if (changes[KEYS.settings]) this.#onSettings(changes[KEYS.settings].newValue ?? {});
    if (changes[KEYS.lastSync]) {
      this.#lastSync = changes[KEYS.lastSync].newValue ?? null;
      this.#refreshStatus();
    }
    if (changes[KEYS.outbox]) {
      const { oldValue, newValue } = changes[KEYS.outbox];
      this.#outbox = newValue ?? { items: [], paused: false };
      this.#refreshStatus();
      // Queued rows are merged into the first page of "all": reload it only when they appear, go or fail,
      // not on every retry count (offline, the alarm rewrites the outbox every 5 minutes).
      const rows = (value) => (value?.items ?? []).map((i) => `${i.clientId}:${i.state}`).join();
      const showsAll = screenOf(this.#nav) === 'bookmarks' && this.#nav.scope.kind === 'all';
      if (showsAll && rows(oldValue) !== rows(newValue)) this.#reloadSoon();
    }
  }

  #reloadSoon = debounce(() => this.#reload(), 500);

  #onSettings(next) {
    const before = this.#settings;
    if (!before) return;
    this.#settings = { ...before, ...next };
    if (next.logLevel && next.logLevel !== before.logLevel) this.logger.setLevel(next.logLevel);
    if (next.address !== before.address || next.apiKey !== before.apiKey) {
      this.#error = null;
      this.#refreshStatus();
      this.#reload();
    } else if (next.viewMode && next.viewMode !== before.viewMode) {
      this.#applyViewMode(next.viewMode);
    }
  }

  #setOffline(offline) {
    if (offline === this.#offline) return;
    this.#offline = offline;
    this.#refreshStatus();
    // The server answered again. The browser stayed online, so no 'online' event will flush the queue.
    if (!offline) this.#send(MSG.FLUSH_OUTBOX).catch(() => {});
  }

  #showError(err) {
    this.#error = err;
    this.#refreshStatus();
  }

  #refreshStatus() {
    this.views.status.render(statusLines({
      offline: this.#offline, lastSync: this.#lastSync, outbox: this.#outbox, error: this.#error, notice: this.#notice,
    }));
  }

  /** Errors lose their class on the way back from the background page; name and status are kept. */
  async #send(type, payload = {}) {
    const response = await this.browser.runtime.sendMessage({ type, ...payload });
    if (response?.ok) return response.result;
    const { name = 'Error', message = 'No answer from the background page', status = null } = response?.error ?? {};
    throw Object.assign(new Error(message), { name, status });
  }
}
