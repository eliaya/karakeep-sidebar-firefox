// Status lines under the navigation, shown only when there is something to say.
// Events: 'command' ('options' | 'retry-load').

import { h, icon, emit } from '../dom.js';
import { errorText, formatTime } from '../text.js';

/**
 * What to show, from sidebar state. Pure, so it is tested without a DOM.
 * @returns {{icon: string, text: string, tone?: 'error', action?: {label: string, command: string}}[]}
 */
export function statusLines({ offline = false, lastSync = null, outbox = { items: [], paused: false }, error = null, notice = null }) {
  const lines = [];
  if (error) {
    const action = error.name === 'UnauthorizedError' || error.name === 'ConfigError'
      ? { label: '開啟設定', command: 'options' }
      : { label: '重試', command: 'retry-load' };
    lines.push({ icon: 'alert', tone: 'error', text: errorText(error), action });
  }
  if (offline) {
    const when = lastSync ? `（上次完整同步 ${formatTime(lastSync.at)}）` : '';
    lines.push({ icon: 'offline', text: `離線，顯示快取內容${when}`, action: { label: '重新連線', command: 'retry-load' } });
  }
  const pending = outbox.items.filter((i) => i.state === 'pending').length;
  const failed = outbox.items.length - pending;
  if (pending && outbox.paused) {
    lines.push({ icon: 'clock', text: `${pending} 筆待同步，API key 被拒而暫停`, action: { label: '開啟設定', command: 'options' } });
  } else if (pending) {
    lines.push({ icon: 'clock', text: `${pending} 筆待同步` });
  }
  if (failed) lines.push({ icon: 'alert', tone: 'error', text: `${failed} 筆同步失敗，可在「全部」中重試或刪除` });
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
