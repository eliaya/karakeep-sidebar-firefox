# Sidebar for Karakeep

[English](README.md) | 繁體中文 | [日本語](README.ja.md)

## 簡介

Sidebar for Karakeep 是 Firefox 的側邊欄擴充套件（Manifest V3），透過 REST API 在側邊欄中瀏覽、搜尋、新增與刪除自架 Karakeep 伺服器上的書籤。

- 本專案為非官方作品，與 Karakeep 專案無隸屬或背書關係，也可與官方擴充套件並存使用。官方擴充套件負責儲存網頁，本專案負責瀏覽。
- 需要 Firefox 140 以上，以及一台可連線的 Karakeep 伺服器。
- 無框架、無建置步驟，直接以原生 ES modules 執行。
- 狀態：0.3.0。已對 Karakeep 0.36.0 完成端對端測試；0.3.0 新增的刪除鈕，API 呼叫與快取已對伺服器實測，按鈕本身以測試頁驗證。尚未上架 AMO。

## 功能

- 範圍：全部、最愛、封存、清單、標籤。
- 搜尋：連線時使用伺服器端搜尋；離線時在本機快取中比對標題、網址與標籤。
- 顯示：List 與 Grid 兩種檢視，選擇會記在設定中。
- 開啟書籤：點選在目前分頁開啟；中鍵、Ctrl+點選（macOS 為 Cmd+點選）在新分頁開啟。文字與檔案類書籤會開啟 Karakeep 的預覽頁。
- 新增書籤：加入目前分頁，或手動輸入網址。
- 重新載入：搜尋框右側的按鈕會重新載入目前的畫面。
- 刪除書籤：在 List 檢視中點選該列的「x」，再於 4 秒內點選「刪除？」。Karakeep 會永久刪除該書籤。刪除需要連線，離線時不會排入佇列。
- 快捷鍵：Alt+Shift+K 開啟側邊欄，可在 `about:addons` 的「管理擴充套件快速鍵」中自訂。
- 離線可用：快取、待送佇列與自動補送，詳見「離線行為」。

## 介面語言

介面語言跟隨 Firefox 的介面語言，擴充套件內沒有語言選項。目前內建英文（`en`，預設）、繁體中文（`zh_TW`）、簡體中文（`zh_CN`）與日文（`ja`）；其他語言的 Firefox 會顯示英文。日期與時間也依 Firefox 的介面語言格式化。

新增一種語言：

1. 把 `_locales/en` 複製為 `_locales/<語言代碼>`（資料夾名稱用底線，例如 `ko`、`pt_BR`），翻譯 `messages.json` 裡每一則的 `message`。
2. 保留 `$1`、`$2` 等代換符號，且與英文版一致；訊息裡不要用其他 `$`。
3. 執行 `node --test`。測試會檢查各語言的鍵相同、代換符號一致，以及程式與頁面用到的鍵都存在。

所有介面文字都在 `_locales/`；`src/` 與 `pages/` 只放鍵，由 `src/core/i18n.js` 的 `t()` 與頁面上的 `data-i18n` 屬性取得文字。

## 開發安裝

1. 在 Firefox 開啟 `about:debugging`。
2. 選擇「這個 Firefox」，按「載入暫用附加元件…」，選取專案根目錄的 `manifest.json`。

暫時附加元件會在 Firefox 重新啟動後移除，需要重新載入。也可以用 web-ext 啟動一個載入此擴充套件的 Firefox：

```sh
npx --yes web-ext@10.9.0 run
```

## 設定

1. 開啟設定頁：在 `about:addons` 中找到本擴充套件並開啟其設定，或在側邊欄的更多選單選「開啟設定」。
2. 填入伺服器網址。必須以 `http://` 或 `https://` 開頭，且為伺服器根網址（例如 `https://karakeep.example.com`），不要加上 `/api/v1`。
3. 在 Karakeep 建立 API key：登入 Karakeep 網頁，進入「Settings > API Keys」建立一組，並複製金鑰。實際名稱可能依版本不同。
4. 將金鑰貼到設定頁，按「測試連線」確認成功，再按「儲存」。

本擴充套件不會替網址猜測通訊協定。猜 `http` 會讓 API key 以明文傳送；猜 `https` 則會讓純 http 的區網伺服器無法使用。因此請自行寫明。

## 用 Ctrl/Cmd+D 儲存目前網頁

1. 預設快捷鍵是 Ctrl+D（macOS 為 Cmd+D），但 Firefox 內建的「加入書籤」快捷鍵優先，必須先清除它，擴充套件的快捷鍵才會生效。
2. 開啟 `about:keyboard`，在「書籤」（Bookmarks）分類找到「將目前分頁加入書籤…」（Bookmark Current Tab…），清除它的按鍵。
3. 若仍無效，到 `about:addons`，按齒輪選「管理擴充套件快速鍵」，把「Save the current page to Karakeep」（繁體中文介面顯示為「儲存目前網頁到 Karakeep」）設為 Ctrl/Cmd+D。
4. 不想動內建快捷鍵時，可以略過第 2 步，把擴充套件的快捷鍵改設為其他組合。
5. 結果以系統通知顯示（已儲存、已有這個書籤、設定有誤或失敗）。離線時會排入待送佇列，連線恢復後自動補送。

## 離線行為

- 每次成功載入的書籤都會寫入本機快取。
- 「同步全部供離線使用」會以每次 100 筆的方式下載所有書籤。
- 離線時，側邊欄顯示快取內容，搜尋改在本機進行。
- 離線時新增的書籤進入待送佇列，並標示「待同步」。連線恢復時、側邊欄開啟時，以及每 5 分鐘，背景頁會自動補送。
- 重複送出是安全的：伺服器遇到已存在的網址，會回傳既有書籤，不會產生重複。
- 補送失敗時的處理：
  - 400：標示「同步失敗」並保留，可重試或刪除。
  - 401：暫停補送，直到 API key 更換。
  - 429 或 5xx：稍後重試，間隔逐次加長。

## 日誌與隱私

- 除錯日誌：每次 API 呼叫的請求編號、方法、路徑與查詢參數、狀態碼、耗時、回應大小與錯誤類別。
- 稽核日誌：變更設定、開啟與新增書籤、同步，以及清除與匯出日誌。
- 日誌只存在本機的 `storage.local`，上限 2,000 筆，超過時捨棄最舊的。
- API key 與 `Authorization` 標頭不會被記錄，由 logger 統一遮蔽。
- 設定頁的「日誌」區塊可依層級與類別篩選、匯出 JSON 或清除。
- 匯出的 JSON 含有你開啟或新增過的網址與搜尋字詞，分享前請先檢查。
- API key 以明文存放在 `storage.local`，與官方擴充套件相同。能讀取你 Firefox 設定檔的人，就能讀到金鑰。
- 本擴充套件只與你自己的 Karakeep 伺服器通訊。顯示縮圖時，瀏覽器另會向書籤所指的圖片與 favicon 主機取圖。
- 完整的資料傳送與儲存說明見 [PRIVACY.md](PRIVACY.md)。

## 權限說明

- `storage`：儲存設定、快取、待送佇列與日誌。
- `alarms`：每 5 分鐘補送一次待送佇列。
- `tabs`：讀取目前分頁的網址與標題（用於「加入目前分頁」），以及在分頁中開啟書籤。
- `notifications`：用快捷鍵儲存網頁後，以系統通知顯示結果。

不申請任何主機權限，請求能成功是因為 Karakeep 伺服器的 CORS 允許這些請求。

擴充套件頁面使用自訂 CSP：`script-src 'self'; object-src 'self'`。Firefox MV3 的預設 CSP 含有 `upgrade-insecure-requests`，會把 http 請求升級為 https，使純 http 的區網伺服器無法連線，所以這裡不含該指令。

## 正式安裝（簽章）

一般版 Firefox 只能安裝已簽章的 XPI。自用時以「不公開上架」頻道簽章：

1. 到 addons.mozilla.org 的 Developer Hub，開啟「API 金鑰」頁面，取得 JWT issuer 與 JWT secret。
2. 在專案根目錄執行：

```sh
npx --yes web-ext@10.9.0 sign --channel unlisted \
  --api-key "$WEB_EXT_API_KEY" --api-secret "$WEB_EXT_API_SECRET"
```

簽章後的 XPI 會放在 `web-ext-artifacts/`，再用 Firefox 的「從檔案安裝附加元件」安裝。

`manifest.json` 的 `data_collection_permissions` 宣告為 `browsingActivity` 與 `authenticationInfo`：儲存網頁時會把網址和標題，以及每次請求的 API key，送往你設定的 Karakeep 伺服器。

## 開發

```sh
node --test
npx --yes web-ext@10.9.0 lint --source-dir .
```

測試只用 Node 內建的 `node:test`，沒有任何相依套件。

目錄分層：

- `src/core/`：日誌、`storage.local` 包裝、訊息型別、網址檢查，與 DOM 無關。
- `src/models/`：資料與商業規則（API 用戶端、設定、書籤、清單與標籤、離線佇列）。
- `src/views/`：只負責 DOM，透過事件回報使用者操作。
- `src/controllers/`：接收 view 事件、呼叫 model、更新 view。
- `src/background/`：alarm 補送、恢復連線補送、訊息處理。
- `pages/`：側邊欄與設定頁的 HTML，以及只負責組裝 model、view、controller 的入口腳本。

依賴規則：view 不 import model；model 不 import view 或 controller，model 的變更以 `EventTarget` 通知 controller。

## 授權

MIT，詳見 `LICENSE`。

Karakeep 的名稱屬於其專案。本專案不使用 Karakeep 的 Logo。
