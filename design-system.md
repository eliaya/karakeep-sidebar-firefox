# design-system.md：Sidebar for Karakeep

## 定位

給自架 Karakeep 的使用者用的書籤面板。放在 Firefox 側邊欄（寬約 260–500 px），讓人一邊看網頁，一邊找到、開啟、新增書籤。資訊密度高，不搶網頁的注意力。

範本來源：Firefox 本身的設計 token（mozilla-firefox/firefox `toolkit/themes/shared/design-system/dist/tokens-shared.css`、`tokens-brand.css`，2026-12-06 取得）。只取色值與尺寸原則，不複製檔案。理由（使用者 2026-12-06 決定）：側邊欄是瀏覽器介面的一部分，應與 Firefox 原生側邊欄看起來一致，並跟著使用者的淺色、深色主題切換。

## 顏色

頁面宣告 `color-scheme: light dark`，顏色一律寫成 `light-dark(淺, 深)`（Firefox 120 起支援，本專案最低版本是 140）。在 `forced-colors` 高對比模式下全部改用系統色（Canvas、CanvasText、ButtonText、LinkText），與 Firefox 的作法相同。

| 角色 | 淺色 | 深色 | 對應 Firefox token | 用法 |
|---|---|---|---|---|
| 背景 | `#FFFFFF` | `#1C1B22` | `--sidebar-background-color` | 面板底色 |
| 文字 | `#15141A` | `#FBFBFE` | `--text-color`（gray-100 / gray-0） | 標題、主要文字 |
| 次要文字 | `color-mix(in srgb, currentColor 69%, transparent)` | 同左 | `--text-color-deemphasized` | 網域、標籤、時間、狀態列 |
| 邊框 | `color-mix(in srgb, currentColor 24%, transparent)` | 同左 | `--border-color-deemphasized` | 輸入框、分隔線 |
| 表面（hover、選取列、縮圖底） | `color-mix(in srgb, currentColor 8%, transparent)` | 同左 | 無直接對應，本專案自訂 | 互動回饋與沒有圖片時的縮圖底色。用半透明的文字色，淺色與深色主題都不用另外指定 |
| 強調 | `#0062FA` | `#00CADB` | `--color-accent-primary`（blue-60 / cyan-30） | 主要按鈕、選取中的導覽項、焦點框、連結。對比：白底 5.09:1，深底 8.52:1 |
| 強調上的文字 | `#FFFFFF` | `#15141A` | `--button-text-color-primary` | 主要按鈕文字 |
| 錯誤 | `#B20037` | `#FFA0AA` | `--text-color-error`（red-70 / red-20） | 錯誤訊息、同步失敗標記。對比：白底 7.12:1，深底 8.84:1 |

- oklch 色值換算成 hex 時四捨五入，誤差在 1 階以內。
- 不使用 CSS 的 `AccentColor`：Firefox 為了隱私把它固定成藍色，不跟隨系統設定（MDN 相容性資料）。
- 離線、待同步狀態不另設顏色，用次要文字加圖示表示。

## 字體

- `font: message-box`，也就是 Firefox 介面本身使用的系統字體。中文缺字時，由系統自動遞補 PingFang TC 或 Microsoft JhengHei。理由：與瀏覽器介面一致；擴充套件也不載入外部字型。
- `ui-monospace, Menlo, Consolas, monospace`：只用於日誌檢視的訊息內容，因為那是機器輸出，需要對齊欄位。
- 字級：比照 Firefox 瀏覽器介面（`tokens-platform.css`：`--font-size-root: unset`、`--font-size-small: 1rem`）。內文與次要資訊都用 `font: message-box` 的系統字級，次要資訊只靠次要文字色區分；區塊標題 `1.133rem`（`--font-size-large`），粗細 600。行高 1.4。

## 間距、圓角、陰影、按鈕

- 間距級距：沿用 Firefox 的 2 / 4 / 8 / 12 / 16 px（`--space-xxsmall` 到 `--space-large`），另加 24 px 給區塊之間的大留白。列表列內距 8 px，區塊之間 12 px，面板左右邊距 8 px（側邊欄窄，寬度留給內容）。
- 圓角：沿用 Firefox。8 px（輸入框、按鈕、縮圖，`--border-radius-medium`），4 px（列表列的 hover 底色、選單項目，`--border-radius-small`）。不用全圓膠囊，標籤除外（標籤用 999 px，因為它是可點的小晶片）。
- 陰影：只有浮出的選單用 Firefox `--box-shadow-level-3` 的形狀 `0 0.375px 1.5px` 加 `0 3px 12px`，顏色取半透明黑。列表列和格狀項目都不加陰影、不加外框。
- 按鈕：主要按鈕高 32 px，強調色底配「強調上的文字」色；圖示按鈕 28×28 px，透明底，hover 時用表面色；每個圖示按鈕都有 `title` 與 `aria-label`。
- 焦點框：2 px 實線強調色（`--focus-outline`），offset 2 px。
- 圖示：內嵌 SVG，16 px，用 `currentColor` 上色，跟著文字色切換主題。

## 版面

- 頂列：搜尋框（佔滿剩餘寬度）、新增書籤、List/Grid 切換、更多選單。
- 第二列：範圍切換「全部 / 最愛 / 封存 / 清單 / 標籤」。點清單或標籤後先顯示清單樹或標籤列表，選定後進入書籤，並顯示返回鍵。
- 狀態列（只在需要時出現）：離線、待同步筆數、上次同步時間、錯誤。
- List view：每列兩行，第一行是 16 px favicon 加標題（單行截斷），第二行是網域與標籤。
- Grid view：`repeat(auto-fill, minmax(120px, 1fr))`，寬 260 px 時兩欄。每格是 16:10 縮圖加最多兩行標題。沒有圖片時，用表面色底加置中的 favicon。項目本身沒有卡片外框。
- 動效：只有 hover 底色 120 ms 過場，沒有淡入，沒有位移。
