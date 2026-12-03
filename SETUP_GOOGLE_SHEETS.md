# Google Sheets 雲端上載設定指南（2 分鐘完成）

本網頁已針對您的試算表（ID：`1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0`）設計好自動建表與雲端同步功能。

## 步驟 1：開啟 Apps Script
1. 打開您的 Google Sheets：  
   https://docs.google.com/spreadsheets/d/1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0/edit?gid=0#gid=0
2. 點選上方選單：**擴充功能（Extensions） → Apps Script**。

## 步驟 2：貼上程式碼
1. 刪除 Apps Script 編輯器內原有的預設程式碼。
2. 打開本資料夾中的 `google_apps_script.gs`，全選複製並貼上到 Apps Script 編輯器中。
3. 按 `Ctrl + S` 儲存專案（可命名為「5A8 雨雪對流實驗上載」）。

## 步驟 3：部署為網路應用程式（Web App）
1. 點擊右上角 **部署（Deploy） → 新增部署作業（New deployment）**。
2. 類型選擇 **網路應用程式（Web app）**。
3. 設定如下：
   - **執行身分（Execute as）**：`我（Me）`
   - **誰可以存取（Who has access）**：`任何人（Anyone）`
4. 點擊 **部署（Deploy）**，並依畫面提示完成 Google 帳戶授權。
5. 複製系統產生的 **網路應用程式網址**（格式如 `https://script.google.com/macros/s/AKfycb.../exec`）。

## 步驟 4：填入網頁設定
您有兩種方式啟用全班同步：
- **方法 A（推薦，全班免設定）**：打開 `js/config.js`，將複製的網址貼入 `DEFAULT_GAS_WEB_APP_URL: '貼在這裡'` 並儲存。之後全班同學一打開網頁即可直接上載！
- **方法 B（即時測試）**：直接打開網頁 → 點擊「👨‍🏫 教師後台」→ 輸入密碼 `kcobaps1` → 點擊「⚙️ Google Sheets 連線設定」→ 貼上網址並儲存。

完成後，首位同學點擊「☁️ 上載兩頁圖表到 Google Sheets」時，系統便會自動在您的試算表建立全新工作表 **`5A8_雨雪與對流紀錄`**，保存所有數據與 PNG 圖表！
