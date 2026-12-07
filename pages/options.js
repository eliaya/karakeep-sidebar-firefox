// Options entry: builds the models and views and hands them to the controller.

import { createStore } from '../src/core/store.js';
import { createLogger } from '../src/core/logger.js';
import { SettingsModel } from '../src/models/settings-model.js';
import { localize } from '../src/views/dom.js';
import { SettingsForm } from '../src/views/options/settings-form.js';
import { LogViewer } from '../src/views/options/log-viewer.js';
import { OptionsController } from '../src/controllers/options-controller.js';

localize(); // static text first, so the controller only has dynamic text left to render

const store = createStore(browser.storage.local);
const logger = createLogger({ store });

new OptionsController({
  browser,
  logger,
  settings: new SettingsModel({ store, logger }),
  views: {
    form: new SettingsForm(document.querySelector('#settings')),
    logs: new LogViewer(document.querySelector('#logs')),
  },
}).start();
