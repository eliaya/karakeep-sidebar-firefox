// The lists tree and the tag list shown after choosing the Lists or Tags scope. Event: 'pick' {kind, id, name}.

import { h, emit } from '../dom.js';
import { t } from '../../core/i18n.js';

export class Picker extends EventTarget {
  constructor(container) {
    super();
    this.container = container;
  }

  /** @param {{id, name, icon, type, children}[]} tree */
  showLists(tree) {
    const node = (list) => h('li', {},
      this.#button({ kind: 'list', id: list.id, name: list.name },
        h('span', { 'aria-hidden': 'true' }, list.icon || ''),
        h('span', { class: 'pick-name' }, list.name),
        list.type === 'smart' && h('span', { class: 'pick-count' }, t('sidebarSmartList'))),
      list.children.length > 0 && h('ul', {}, list.children.map(node)),
    );
    this.container.replaceChildren(h('ul', { class: 'picker' }, tree.map(node)));
  }

  /** @param {{id, name, numBookmarks}[]} tags */
  showTags(tags) {
    this.container.replaceChildren(h('ul', { class: 'picker' }, tags.map((tag) => h('li', {},
      this.#button({ kind: 'tag', id: tag.id, name: tag.name },
        h('span', { class: 'pick-name' }, tag.name),
        h('span', { class: 'pick-count', 'aria-label': t('sidebarTagCount', String(tag.numBookmarks)) }, String(tag.numBookmarks))),
    ))));
  }

  #button(detail, ...children) {
    return h('button', { type: 'button', class: 'pick', onclick: () => emit(this, 'pick', detail) }, ...children);
  }
}
