// Wording of the notification shown after the "save current page" shortcut. Pure, so it is testable without a browser.
// Errors are matched by class name because core must not import the models that define them.

const MAX_REASON = 80;

/**
 * @param {{url: string | null, result?: {state: 'sent', created: boolean} | {state: 'queued'}, error?: Error}} outcome
 *   url is the tab's http(s) URL, or null when the tab cannot be saved.
 * @returns {string}
 */
export function saveMessage({ url, result, error }) {
  if (!url) return '此頁面無法儲存到 Karakeep';
  if (error) {
    if (error.name === 'ConfigError') return '請先在設定頁設定伺服器網址與 API key';
    if (error.name === 'UnauthorizedError') return 'API key 無效，請到設定頁更新';
    return `儲存失敗：${String(error.message ?? error.name ?? '未知錯誤').slice(0, MAX_REASON)}`;
  }
  if (result?.state === 'queued') return '離線中，已排入佇列，恢復連線後自動同步';
  return result?.created === false ? 'Karakeep 已有這個書籤' : '已儲存到 Karakeep';
}
