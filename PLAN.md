# Sidebar for Karakeep：Firefox 擴充套件計劃書

日期：2026-12-06　狀態：v2，方案 B、design-system.md、ID 與 MIT 授權皆已確認；MVP 已實作，待真實 Firefox 與伺服器實測

## 1. 目標

在 Firefox 側邊欄（Sidebar）中瀏覽、搜尋自架 Karakeep 伺服器上的書籤，點選後在分頁開啟。與官方擴充套件並存，不取代它（儲存網頁仍可用官方擴充套件）。

## 2. 現況查證（2026-12-06）

| 項目 | 事實 | 來源 |
|---|---|---|
| Karakeep 最新版 | v0.36.0（2026-12-06 發布），AGPL-3.0 | `gh repo view karakeep-app/karakeep` |
| 官方擴充套件 | MV3，只有 `action` 彈出視窗，**沒有** `sidebar_action`；只能存書籤，不能瀏覽 | `apps/browser-extension/manifest.json` |
| 官方相關需求 | Issue #478「Access hoarded content via extension」仍為 open | GitHub issues |
| REST API | `{address}/api/v1`，Bearer API key，游標分頁（`nextCursor` 為 `null` 表示結束） | `packages/open-api/karakeep-openapi-spec.json` |
| CORS | API 設定 `origin: "*"`、允許 `Authorization` 標頭，擴充套件頁面可直接 `fetch` | `packages/api/index.ts` |
| Firefox | 最新 161.0.1，ESR 153.8.0；`sidebar_action` 自 Firefox 54 起支援 | product-details.mozilla.org、MDN BCD |
| MV3 預設 CSP | `script-src 'self'; upgrade-insecure-requests;`，會把 `http://` 請求升級為 https，導致區網 http 伺服器失敗，必須明確覆寫 CSP | MDN Content Security Policy |
| AMO 上架 | MV3 必須自訂 `gecko.id`；2025-11-03 起新上架的擴充套件必須宣告 `data_collection_permissions` | MDN browser_specific_settings |
| 快捷鍵 | Firefox 的 `Ctrl+Shift+K` 是網頁主控台，不可使用 | Firefox 內建快捷鍵 |
| 工具 | `web-ext` 10.9.0（Mozilla 官方，用於 lint/run/sign） | npm |

## 3. 參考專案評估

| 專案 | 做法 | 授權 | 可借鏡之處 | 問題 |
|---|---|---|---|---|
| [karakeep-app/karakeep](https://github.com/karakeep-app/karakeep) `apps/browser-extension` | React + tRPC + crxjs，依附 monorepo | AGPL-3.0 | 設定頁流程、自訂 CSP 以支援 http | 建置依賴整個 pnpm monorepo；複製程式碼會使本專案變成 AGPL |
| [sushistack/karakeep-sidebar](https://github.com/sushistack/karakeep-sidebar) | fork 官方擴充套件，用 `sidebarAction.setPanel()` 把 Karakeep **網頁** 塞進側邊欄，再注入 CSS/JS 壓縮卡片 | **無授權檔** | 證明需求存在；`_execute_sidebar_action` 快捷鍵 | 外部 URL 可能被 Firefox 拒絕；網頁登入狀態受 State Partitioning 影響，需要 localStorage 橋接；`compact-cards.js` 依賴上游 Tailwind class 名稱，Karakeep 改版就會壞；快捷鍵與網頁主控台衝突 |
| [aazanabili/karakeepExtensions](https://github.com/aazanabili/karakeepExtensions) | Chrome MV3，原生 JS，直接呼叫 REST API（新分頁儀表板） | **無授權檔** | 證明純 `fetch` + REST 可行，無需框架 | 僅 Chrome；不可複製程式碼 |
| [bym0/hoarder-firefox](https://github.com/bym0/hoarder-firefox) | Firefox 彈出視窗，僅儲存 | **無授權檔** | 無 | 2025-04 後未更新，僅供參考 |
| [sissbruecker/linkding-extension](https://github.com/sissbruecker/linkding-extension) | 同類自架書籤服務；原生 JS + lit + rollup；omnibox 搜尋書籤 | MIT | 輕量架構；omnibox 搜尋可作為第二階段功能 | 沒有側邊欄 |

## 4. 方案比較與建議

| | A：側邊欄嵌入 Karakeep 網頁 | **B：自建側邊欄，呼叫 REST API（建議）** |
|---|---|---|
| 穩定性 | 低，Karakeep UI 改版就會壞 | 高，依賴有版本號的 `/api/v1` |
| 登入 | 網頁 cookie / localStorage，受分區影響 | API key，存在 `storage.local` |
| 權限 | 需要 host 權限與 content script | 只需 `storage` |
| 窄版面 | 需注入 CSS 改寫網頁版面 | 從頭為側邊欄寬度設計 |
| 程式量 | 少，但脆弱 | 約 500 至 700 行，無框架、無建置步驟 |

**建議採用 B。** 不使用 `@karakeep/sdk`（AGPL），直接用 `fetch` 呼叫公開文件化的 API；不複製官方程式碼與 Logo。這樣本專案可採 MIT 授權。

## 5. MVP 範圍（v2，2026-12-06 依使用者需求更新）

1. **設定頁**
   - 欄位：伺服器網址、API key、日誌層級（info / debug）、預設檢視（List / Grid）。
   - 「測試連線」呼叫 `GET /users/me`。
   - 所有設定只存 `storage.local`，不用 `storage.sync`。
2. **側邊欄瀏覽**
   - 範圍：全部、最愛、封存、清單（樹狀，依 `parentId`）、標籤。
   - 搜尋：線上用 `GET /bookmarks/search`；離線時在本機快取中比對標題、網址、標籤。
   - 往下捲時依 `nextCursor` 載入下一頁。
3. **兩種顯示**
   - List view：favicon、標題、網域、標籤。
   - Grid view：縮圖用 `content.imageUrl`，那是外部圖片，不需要授權。沒有縮圖時用 favicon 佔位。
   - 切換結果記在設定裡。
4. **開啟書籤**
   - 點選在目前分頁開啟；中鍵或 Ctrl/Cmd+點選開新分頁。
   - 筆記與檔案類書籤開啟 `{address}/dashboard/preview/{id}`。
5. **新增書籤**
   - 方式：「加入目前分頁」，或手動輸入網址與標題。
   - 呼叫 `POST /bookmarks`。同一網址已存在時伺服器回 200 並回傳既有書籤，所以重送是冪等的，離線佇列重送不會產生重複。
6. **離線**
   - 讀取：每次成功取得的書籤都寫入本機快取，離線時從快取顯示與搜尋。另有「同步全部供離線使用」，以每頁 100 筆走完 `GET /bookmarks`。
   - 新增：離線或網路錯誤時放進待送佇列（outbox），列表中標「待同步」。
   - 補送時機：恢復連線、側邊欄開啟、背景每 5 分鐘一次的 alarm。
   - 補送失敗的處理：
     - 400：標為失敗並保留，讓使用者刪除或重試。
     - 401：暫停補送，直到 API key 更新。
     - 429 或 5xx：退避後重試。
   - 只由背景頁補送，避免側邊欄和背景同時送出。
7. **日誌**
   - **除錯日誌**：每次 API 呼叫記錄請求編號、方法、路徑與查詢參數、狀態碼、耗時、回應大小、錯誤類別。
   - **稽核日誌**：記錄操作者動作與結果，包括變更設定、開啟書籤、新增書籤（已送出、已排入佇列、補送成功或失敗）、同步、清除或匯出日誌。
   - **不寫入的內容**：API key 與 `Authorization` 標頭一律不記錄，由 logger 統一遮蔽。
   - **儲存**：`storage.local` 環狀緩衝（上限 2,000 筆），同時輸出到 console。
   - **檢視**：設定頁可依層級與類別篩選、匯出 JSON、清除。日誌只存本機；匯出檔含瀏覽網址，畫面上會註明。

**不做（第二階段再議）**：編輯標籤、刪除或封存書籤、需要授權的資產縮圖、omnibox 搜尋、Chrome `side_panel`。

## 6. 技術設計：MVC

無框架、無建置步驟，原生 ES modules。日後新功能一律依「model 加 view 加 controller」新增檔案，不改其他層。

```
manifest.json
src/
  core/                    # 與 DOM 無關，可被任何層使用
    logger.js              # debug/audit 日誌、遮蔽、環狀緩衝
    store.js               # storage.local 的薄包裝與鍵名常數
    messages.js            # 背景與頁面之間的訊息型別
  models/                  # 資料與商業規則，不碰 DOM
    api-client.js          # fetch、逾時、錯誤分類、API 日誌
    settings-model.js
    bookmark-model.js      # 線上取得、寫入快取、離線讀取與搜尋
    taxonomy-model.js      # 清單與標籤
    outbox-model.js        # 離線新增佇列與補送
  views/                   # 只負責 DOM，透過事件回報使用者操作
    sidebar/               # toolbar、scope-nav、status-bar、bookmark-list、bookmark-grid、add-form
    options/               # settings-form、log-viewer
  controllers/             # 接 view 事件、呼叫 model、更新 view
    sidebar-controller.js
    options-controller.js
  background/background.js # alarm 補送、恢復連線補送、訊息處理
pages/sidebar.html  pages/options.html   # 入口，只負責組裝 MVC
icons/
test/                      # node:test，測 core 與 models（以假的 fetch 和 storage 注入）
```

- **依賴方向**：view 不 import model；model 不 import view 或 controller；model 的變更透過原生 `EventTarget` 通知 controller。
- **可測試**：`api-client` 與 `store` 以參數注入，測試時換成假的 fetch 和 storage。

**manifest 重點**
- `permissions`：`storage`、`alarms`、`tabs`。
  - `alarms`：背景定期補送。
  - `tabs`：讀取目前分頁的網址與標題，用於「加入目前分頁」。依 MDN，沒有 `tabs` 權限或 host 權限時讀不到 `url` 與 `title`。
- 需要背景頁：`background.scripts`，Firefox MV3 為事件頁。
- 自訂 CSP：`script-src 'self'; object-src 'self'`，以支援 http 伺服器。
- 快捷鍵：`_execute_sidebar_action` 設為 `Alt+Shift+K`。
- `gecko`：`id`、`strict_min_version: 140.0`、`data_collection_permissions`。
- **快取容量**：Firefox 的 `storage.local` 受 IndexedDB 配額限制（MDN），幾千筆精簡書籤不會到上限。若使用者書籤上萬筆，再評估是否加 `unlimitedStorage`。

## 7. 待確認風險

| 風險 | 信心 | 處理方式 |
|---|---|---|
| `moz-extension://` 頁面對 `http://` 區網伺服器的 fetch 是否被混合內容阻擋 | 可能可行（官方擴充套件以同樣 CSP 支援 http） | 實測 http 與 https 伺服器 |
| `data_collection_permissions` 應填 `none` 還是 `bookmarksInfo` / `searchTerms`（資料只送到使用者自己的伺服器） | 不確定 | 上架 AMO 前查 Extension Workshop 的說明 |
| `Alt+Shift+K` 是否與其他快捷鍵衝突 | 可能無衝突 | 實測；使用者也可在 `about:addons` 自訂 |
| 智慧清單（smart list）能否用 `/lists/{id}/bookmarks` 取得 | 不確定 | 實測 |
| API key 明文存在 `storage.local` | 確定，與官方擴充套件相同 | 在 README 說明 |

## 8. 實作流程與驗收

- 視覺依 `design-system.md`。

| 步驟 | 驗收條件 |
|---|---|
| 1. core 與 models + 測試 | `node --test` 通過：分頁在 `nextCursor` 為 `null` 時停止、網址正規化、401/429/網路錯誤分類、日誌遮蔽 API key、outbox 離線排入與補送、離線搜尋 |
| 2. 設定頁 | 對真實伺服器「測試連線」成功；錯誤的 key 顯示 401 提示 |
| 3. 側邊欄 | 全部 / 最愛 / 封存 / 清單 / 標籤 / 搜尋皆可載入並捲動分頁；List 與 Grid 可切換；點選能開啟分頁；離線時顯示快取並可新增，恢復連線後自動補送 |
| 3b. 日誌 | 每次 API 呼叫與操作都出現在日誌檢視；匯出的 JSON 不含 API key |
| 4. manifest 與打包 | `npx web-ext lint` 0 錯誤；在 `about:debugging` 暫時載入可用 |
| 5. 實測 | 以使用者提供的伺服器網址與 API key 測試，http 與 https 各一 |

**安裝方式**
- 正式版 Firefox 只能安裝已簽章的 XPI。
- 簽章用 `web-ext sign`，需要 AMO API 金鑰，可選「不公開上架（unlisted）」只自用。
- 開發期間用 `about:debugging` 暫時載入即可。

## 9. 需要使用者決定

1. 標籤在書籤列中以 `#名稱` 純文字顯示（不用晶片），是否寫入 design-system.md。
2. 提供一台測試用 Karakeep 伺服器網址與 API key，或由使用者自行依 README 實測。

## 10. AMO（addons.mozilla.org）上架計劃（2026-12-07）

依據：Extension Workshop 的 Add-on Policies、Firefox built-in data consent、Submitting an add-on、Source code submission、Create an appealing listing（mozilla/extension-workshop，2026-12-07 讀取）。

### 10.1 上架前必須修正（目前會被擋或違反政策）

| 項目 | 現況 | 要求與作法 |
|---|---|---|
| 資料收集宣告 | `data_collection_permissions.required: ["none"]` | 政策定義：資料離開瀏覽器即算傳輸，即使是送到使用者自己的伺服器。儲存網頁時會把目前分頁的網址和標題送到 Karakeep，屬於 `browsingActivity`；API key 以 Bearer 送出，可能屬於 `authenticationInfo`。建議改為 `["browsingActivity", "authenticationInfo"]`，並在 Notes for Reviewers 說明資料只送往使用者設定的伺服器。`searchTerms` 依定義是「輸入搜尋引擎或瀏覽器的搜尋字詞」，側邊欄搜尋框不屬於此類，暫不宣告。 |
| 隱私權政策 | 沒有 | 有資料離開使用者裝置時必須提供。新增 `PRIVACY.md`，內容同時貼到 AMO 的 privacy policy 欄位。要點：只送往使用者設定的 Karakeep 伺服器，不送給開發者或第三方；日誌只存本機；API key 以明文存在 `storage.local`。 |
| 版本號 | 0.2.0 已發布 | 修改 manifest 後要升版，改為 0.2.1；AMO 不接受重複的版本號。 |
| 端對端實測 | 未做 | 送審前以真實 Karakeep 伺服器實測（PLAN §8 步驟 5）。審查員可能實際操作；Notes for Reviewers 要提供可用的測試伺服器與 API key，或說明如何自架。 |

### 10.2 商店頁素材

| 素材 | 要求 | 現況 |
|---|---|---|
| 名稱 | 不含「Firefox」即不受該命名規則限制；第三方商標以「for Karakeep」並註明非官方 | 「Sidebar for Karakeep」，說明已寫 Unofficial |
| 摘要 | 250 字元以內 | 待寫（en、zh-TW、zh-CN、ja） |
| 說明 | 不限長度，支援有限的 Markdown；必須寫明傳送哪些資料（No Surprises） | 待寫，四種語言 |
| 圖示 | 上傳 32×32 與 64×64 的 PNG 或 JPEG | 只有 SVG，待輸出 PNG |
| 截圖 | 建議 1280×800（或 1.6:1） | 現有截圖只有側邊欄寬度，待重拍：瀏覽器視窗搭配側邊欄 |
| 分類 | 最多兩個，一個足夠就不要選兩個 | 待選 |
| 授權、支援網站 | 授權 MIT；支援網站指向 GitHub issues | 待填 |
| 原始碼 | 未壓縮、未打包時不必另附原始碼 | 本專案無建置步驟，不需要 |
| 相容平台 | Firefox for Android 沒有側邊欄 | 上傳時只勾 Firefox（桌面版） |

### 10.3 分工與順序

1. **使用者**：決定資料收集宣告，並提供測試伺服器與 API key。
2. **開發**：修改 manifest、新增 `PRIVACY.md`、升版 0.2.1，跑測試與 lint。
3. **開發**：端對端實測，修正發現的問題。
4. **開發**：準備商店頁素材，包括四種語言的摘要與說明、PNG 圖示、1280×800 截圖、審查員說明。
5. **使用者**：登入 AMO 開發者帳號（Firefox 帳號），同意 Developer Agreement。
6. **送審**：二擇一：使用者在 AMO 網頁上傳 zip 並貼上素材；或使用者提供 AMO API 金鑰（JWT issuer 與 secret，以環境變數提供，不寫入檔案），由開發端以 `web-ext sign --channel=listed` 送出。
7. **審查後**：依審查意見修正；通過後在 GitHub 與 GitLab 發布同版本 Release，附上 AMO 簽章後的 XPI。
