// Status lines under the navigation, shown only when there is something to say.
// Events: 'command' ('options' | 'retry-load').

import { h, icon, emit } from '../dom.js';
import { t } from '../../core/i18n.js';
import { errorText, formatTime } from '../text.js';

/**
 * What to show, from sidebar state. Pure, so it is tested without a DOM.
 * @returns {{icon: string, text: string, tone?: 'error', action?: {label: string, command: string}}[]}
 */
export function statusLines({ offline = false, lastSync = null, outbox = { items: [], paused: false }, error = null, notice = null }) {
  const lines = [];
  if (error) {
    const action = error.name === 'UnauthorizedError' || error.name === 'ConfigError'
      ? { label: t('commonOpenSettings'), command: 'options' }
      : { label: t('commonRetry'), command: 'retry-load' };
    lines.push({ icon: 'alert', tone: 'error', text: errorText(error), action });
  }
  if (offline) {
    const text = lastSync ? t('sidebarOfflineSynced', formatTime(lastSync.at)) : t('sidebarOffline');
    lines.push({ icon: 'offline', text, action: { label: t('sidebarReconnect'), command: 'retry-load' } });
  }
  const pending = outbox.items.filter((i) => i.state === 'pending').length;
  const failed = outbox.items.length - pending;
  if (pending && outbox.paused) {
    lines.push({ icon: 'clock', text: t('sidebarPendingPaused', String(pending)), action: { label: t('commonOpenSettings'), command: 'options' } });
  } else if (pending) {
    lines.push({ icon: 'clock', text: t('sidebarPending', String(pending)) });
  }
  if (failed) lines.push({ icon: 'alert', tone: 'error', text: t('sidebarFailed', String(failed)) });
  if (notice) lines.push({ icon: 'check', text: notice });
  return lines;
}

export class StatusBar extends EventTarget {
  constructor(root) {
    super();
    this.root = root;
  }

  render(lines) {
    this.root.hidden = !lines.length;
    this.root.replaceChildren(...lines.map((line) => h('p', { class: `status-line${line.tone ? ` tone-${line.tone}` : ''}` },
      icon(line.icon),
      h('span', {}, line.text),
      line.action && h('button', { type: 'button', class: 'link', onclick: () => emit(this, 'command', line.action.command) }, line.action.label),
    )));
  }
}
