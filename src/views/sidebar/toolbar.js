// Top row: search box, refresh, add toggle, List/Grid toggle and the "more" menu.
// Events: 'search' (raw text), 'toggle-add', 'toggle-view', 'command' ('retry-load' | 'sync' | 'options' | 'open-karakeep').

import { emit } from '../dom.js';
import { t } from '../../core/i18n.js';

export class Toolbar extends EventTarget {
  constructor(root, menu) {
    super();
    this.input = root.querySelector('input[type="search"]');
    this.refreshButton = root.querySelector('[data-action="refresh"]');
    this.addButton = root.querySelector('[data-action="add"]');
    this.viewButton = root.querySelector('[data-action="view"]');
    this.menu = menu;
    const menuButton = root.querySelector('[data-action="menu"]');

    this.input.addEventListener('input', () => emit(this, 'search', this.input.value));
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.input.value) {
        this.input.value = '';
        emit(this, 'search', '');
      }
    });
    this.refreshButton.addEventListener('click', () => emit(this, 'command', 'retry-load'));
    this.addButton.addEventListener('click', () => emit(this, 'toggle-add'));
    this.viewButton.addEventListener('click', () => emit(this, 'toggle-view'));
    // Placed before it shows (popovers default to the centre of the viewport), focused once it is visible.
    menu.addEventListener('beforetoggle', (e) => {
      if (e.newState !== 'open') return;
      const box = menuButton.getBoundingClientRect();
      menu.style.top = `${box.bottom + 4}px`;
      menu.style.right = `${document.documentElement.clientWidth - box.right}px`;
    });
    menu.addEventListener('toggle', (e) => e.newState === 'open' && menu.querySelector('button:not(:disabled)')?.focus());
    menu.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-command]');
      if (!button) return;
      menu.hidePopover();
      emit(this, 'command', button.dataset.command);
    });
  }

  clearSearch() {
    this.input.value = '';
  }

  setViewMode(mode) {
    const next = mode === 'grid' ? 'list' : 'grid';
    const label = next === 'grid' ? t('sidebarSwitchToGrid') : t('sidebarSwitchToList');
    this.viewButton.title = label;
    this.viewButton.setAttribute('aria-label', label);
    this.viewButton.querySelector('use').setAttribute('href', `#i-${next}`);
  }

  setAddOpen(open) {
    this.addButton.setAttribute('aria-expanded', String(open));
  }

  /** Commands that need a configured server are disabled until there is one. */
  setConfigured(configured) {
    for (const command of ['sync', 'open-karakeep']) {
      this.menu.querySelector(`[data-command="${command}"]`).disabled = !configured;
    }
    this.refreshButton.disabled = !configured;
    this.addButton.disabled = !configured;
  }
}
