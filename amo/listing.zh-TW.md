# Sidebar for Karakeep（繁體中文）

## Name

Sidebar for Karakeep

## Summary

非官方。在 Firefox 側邊欄瀏覽、搜尋並儲存自架 Karakeep 伺服器上的書籤，支援列表與格狀檢視、清單、標籤，以及會排入待送佇列的離線快取。

## Description

**非官方作品，與 Karakeep 專案無隸屬關係。** Sidebar for Karakeep 是獨立的 Firefox 擴充套件，可與官方的 Karakeep 擴充套件並存使用。

讓你的 Karakeep 書籤在 Firefox 側邊欄中隨手可得。

**功能**

* 依範圍瀏覽書籤：全部、最愛、封存、清單、標籤。
* 在側邊欄搜尋。連線時由你的 Karakeep 伺服器搜尋；離線時在本機快取中比對標題、網址與標籤。
* 點選即可開啟書籤；按中鍵或 Ctrl+點選（macOS 為 Cmd+點選）會在新分頁開啟。
* 列表與格狀兩種檢視，選擇會被記住。
* 與 Karakeep 相同的清單（含智慧清單）與標籤。
* 加入目前分頁，或手動輸入網址。
* 離線快取與待送佇列：載入過的書籤會快取在本機。離線時儲存的網頁會排入佇列並標示「待同步」，連線恢復後自動補送。重複送出是安全的，因為 Karakeep 會回傳既有的書籤。
* 用 Ctrl+D（macOS 為 Cmd+D）儲存目前網頁。Firefox 內建的「將目前分頁加入書籤…」快捷鍵優先，要使用本擴充套件的快捷鍵，請開啟 about:keyboard，在「書籤」分類找到「將目前分頁加入書籤…」，清除它的按鍵。結果會以系統通知顯示。
* 以 Alt+Shift+K 開啟側邊欄。兩個快捷鍵都可在 about:addons 的「管理擴充套件快速鍵」中自訂。
* 除錯與稽核日誌，只存在本機：記錄 API 呼叫（方法、路徑、狀態碼、耗時，絕不含 API key）與你的操作，可在設定頁篩選、匯出 JSON 或清除。
* 介面語言跟隨 Firefox：英文、繁體中文、簡體中文與日文。

**需求**

* 一台可連線的自架 Karakeep 伺服器，以及在 Karakeep 建立的 API key（Settings > API Keys）。
* 桌面版 Firefox 140 以上。Firefox for Android 沒有側邊欄，不支援。

**設定**

1. 開啟擴充套件的設定頁。
2. 填入伺服器網址，例如 https://karakeep.example.com（不要加 /api/v1）。
3. 貼上 API key，按「測試連線」，再按「儲存」。

**傳送的資料**

本擴充套件只與你設定的 Karakeep 伺服器通訊，沒有開發者的伺服器、沒有分析工具，也不使用第三方服務。送往你的伺服器的資料有：API key（每次請求的 Authorization 標頭）；你儲存網頁時該頁的網址與標題；你在側邊欄搜尋框輸入的文字；以及讀取書籤、清單與標籤的請求。儲存在你的瀏覽器本機的資料有：設定（API key 以明文儲存）、書籤快取、離線佇列，以及最多 2,000 筆日誌（日誌絕不含 API key）。縮圖與 favicon 取自 Karakeep 中記錄的網址，因此 Firefox 可能會連線到那些網站。詳情請見隱私權政策。

Karakeep 是其專案的商標，本擴充套件不使用其 Logo。
