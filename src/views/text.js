// User-facing wording (Traditional Chinese). Works on real errors and on the plain { name, status } objects
// the background page sends back, since error classes do not survive messaging.

export function errorText(err) {
  switch (err?.name) {
    case 'UnauthorizedError': return 'API key 無效或已失效，請到設定頁更新。';
    case 'RateLimitedError': return '伺服器暫時拒絕過多的請求，請稍後再試。';
    case 'ConfigError': return '尚未設定伺服器網址或 API key。';
    case 'NetworkError': return '無法連線到伺服器，請確認網址與網路連線。';
    case 'TimeoutError': return '伺服器沒有回應，請稍後再試。';
    case 'HttpError':
      return err.status >= 400 ? `伺服器回應錯誤（HTTP ${err.status}）。` : '伺服器的回應不是 Karakeep API，請確認伺服器網址。';
    case 'TypeError': return '網址格式不正確，只能加入 http 或 https 網址。';
    default: return '發生未預期的錯誤，詳細內容已寫入日誌。';
  }
}

const short = new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const full = new Intl.DateTimeFormat('zh-TW', {
  month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

/** "12/6 14:30" */
export const formatTime = (iso) => short.format(new Date(iso));
/** "12/06 14:30:12", for the log viewer. */
export const formatLogTime = (iso) => full.format(new Date(iso));
