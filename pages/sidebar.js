// Sidebar entry: builds the models and views and hands them to the controller.

import { createStore } from '../src/core/store.js';
import { createLogger } from '../src/core/logger.js';
import { createApiClient } from '../src/models/api-client.js';
import { SettingsModel } from '../src/models/settings-model.js';
import { BookmarkModel } from '../src/models/bookmark-model.js';
import { TaxonomyModel } from '../src/models/taxonomy-model.js';
import { OutboxModel } from '../src/models/outbox-model.js';
import { localize } from '../src/views/dom.js';
import { Toolbar } from '../src/views/sidebar/toolbar.js';
import { AddForm } from '../src/views/sidebar/add-form.js';
import { ScopeNav } from '../src/views/sidebar/scope-nav.js';
import { StatusBar } from '../src/views/sidebar/status-bar.js';
import { BookmarkList } from '../src/views/sidebar/bookmark-list.js';
import { Picker } from '../src/views/sidebar/picker.js';
import { SidebarController } from '../src/controllers/sidebar-controller.js';

localize(); // static text first, so the controller only has dynamic text left to render

const $ = (selector) => document.querySelector(selector);
const store = createStore(browser.storage.local);
const logger = createLogger({ store });
const settings = new SettingsModel({ store, logger });
const api = createApiClient({ getConfig: () => settings.load(), logger });
const outbox = new OutboxModel({ api, store, logger }); // read here only; the background page writes it
const content = $('#content');

new SidebarController({
  browser,
  store,
  logger,
  settings,
  outbox,
  bookmarks: new BookmarkModel({ api, store, logger, outbox }),
  taxonomy: new TaxonomyModel({ api, store, logger }),
  views: {
    toolbar: new Toolbar($('#toolbar'), $('#menu')),
    addForm: new AddForm($('#add-panel')),
    nav: new ScopeNav($('.scopes'), $('.crumb')),
    status: new StatusBar($('#status')),
    list: new BookmarkList(content, $('#main')),
    picker: new Picker(content),
  },
}).start();
