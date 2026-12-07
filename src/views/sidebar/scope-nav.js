// Scope buttons (All / Favorites / Archived / Lists / Tags) and the back row shown inside a list or tag.
// Events: 'select' (scope kind), 'back'.

import { emit } from '../dom.js';

export class ScopeNav extends EventTarget {
  constructor(nav, crumb) {
    super();
    this.buttons = [...nav.querySelectorAll('button[data-scope]')];
    this.crumb = crumb;
    this.crumbTitle = crumb.querySelector('.crumb-title');
    nav.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-scope]');
      if (button) emit(this, 'select', button.dataset.scope);
    });
    crumb.querySelector('[data-action="back"]').addEventListener('click', () => emit(this, 'back'));
  }

  /** @param {string | null} kind the highlighted scope, or null while searching */
  setCurrent(kind) {
    for (const button of this.buttons) {
      if (button.dataset.scope === kind) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }

  /** @param {string | null} title the list or tag being browsed; null hides the back row */
  setCrumb(title) {
    this.crumb.hidden = !title;
    this.crumbTitle.textContent = title ?? '';
  }
}
