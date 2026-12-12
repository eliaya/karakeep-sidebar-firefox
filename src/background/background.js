// Event page. Thin glue: wires the models to browser events. All listeners are registered synchronously at
// the top level, because Firefox only delivers a wake-up event to listeners that exist when the script first runs.
// This page is the only writer of the outbox, so pages and this page never race on it.

import { createStore, KEYS } from '../core/store.js';
import { createLogger } from '../core/logger.js';
import { MSG } from '../core/messages.js';
import { httpUrl } from '../core/url.js';
import { saveMessage } from '../core/save-feedback.js';
import { createApiClient } from '../models/api-client.js';
import { SettingsModel } from '../models/settings-model.js';
import { OutboxModel } from '../models/outbox-model.js';
import { BookmarkModel } from '../models/bookmark-model.js';

const FLUSH_ALARM = 'outbox-flush';
const FLUSH_EVERY_MINUTES = 5;

const store = createStore(browser.storage.local);
const logger = createLogger({ store });
const settings = new SettingsModel({ store, logger });
const api = createApiClient({ getConfig: () => settings.load(), logger }); // reads current settings on every call
const outbox = new OutboxModel({ api, store, logger });
const bookmarks = new BookmarkModel({ api, store, logger, outbox });

/** Background work has nobody to report to, so failures are logged, never left as unhandled rejections. */
const safely = (promise, event) => promise.catch((error) => logger.error(event, { error }));
const flush = () => safely(outbox.flush(), 'background.flush.failed');

/** Saves the shortcut's tab (or the active one) and reports the outcome in a notification. add() audits the save. */
async function saveCurrentTab(tab) {
  tab ??= (await browser.tabs.query({ active: true, currentWindow: true }))[0];
  const url = httpUrl(tab?.url);
  let result;
  let error;
  if (url) {
    try {
      result = await bookmarks.add({ url, title: tab.title });
    } catch (err) {
      error = err;
    }
  } else {
    logger.audit('command.save-current-tab.rejected', { url: tab?.url ?? null }, 'warn');
  }
  await browser.notifications.create({
    type: 'basic',
    iconUrl: browser.runtime.getURL('icons/icon.svg'),
    title: 'Sidebar for Karakeep',
    message: saveMessage({ url, result, error }),
  });
}

const handlers = {
  [MSG.FLUSH_OUTBOX]: () => outbox.flush(),
  [MSG.SYNC_ALL]: () => bookmarks.syncAll(),
  [MSG.ADD_BOOKMARK]: (msg) => bookmarks.add({ url: msg.url, title: msg.title }),
  [MSG.DELETE_BOOKMARK]: (msg) => bookmarks.remove(msg.id),
  [MSG.OUTBOX_RETRY]: async (msg) => {
    await outbox.retry(msg.clientId);
    return outbox.flush();
  },
  [MSG.OUTBOX_REMOVE]: (msg) => outbox.remove(msg.clientId),
};

browser.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === FLUSH_ALARM) flush();
});

browser.commands.onCommand.addListener((command, tab) => {
  if (command === 'save-current-tab') safely(saveCurrentTab(tab), 'background.save-current-tab.failed');
});

browser.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== browser.runtime.id || !Object.hasOwn(handlers, msg?.type)) return undefined;
  // Error classes do not survive the message boundary, so the caller gets a plain description.
  return Promise.resolve()
    .then(() => handlers[msg.type](msg))
    .then(
      (result) => ({ ok: true, result }),
      (err) => ({ ok: false, error: { name: err?.name, message: err?.message, status: err?.status ?? null } }),
    );
});

browser.storage.onChanged.addListener((changes, area) => {
  // Filter first: the logger writes to storage too, and logging for every change would loop.
  const change = area === 'local' && changes[KEYS.settings];
  if (!change) return;
  const before = change.oldValue ?? {};
  const after = change.newValue ?? {};
  if (after.logLevel && after.logLevel !== before.logLevel) {
    try {
      logger.setLevel(after.logLevel);
    } catch (error) {
      logger.warn('background.log-level.invalid', { error });
    }
  }
  // The options page saves the key from another context; a new key is how a 401 pause ends.
  if (after.apiKey !== before.apiKey) safely(outbox.resume().then(flush), 'background.resume.failed');
});

globalThis.addEventListener('online', flush);

// Creating an alarm with an existing name resets its schedule, and this script runs on every wake.
const ensureAlarm = (alarm) => alarm ?? browser.alarms.create(FLUSH_ALARM, { periodInMinutes: FLUSH_EVERY_MINUTES });
safely(browser.alarms.get(FLUSH_ALARM).then(ensureAlarm), 'background.alarm.failed');
safely(settings.load().then((s) => logger.setLevel(s.logLevel)), 'background.settings.failed');
flush(); // browser start-up and every wake
