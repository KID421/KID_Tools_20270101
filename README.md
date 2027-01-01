# KID 工具

個人用的年度目標、待辦、提醒與記帳。可以安裝到電腦和手機，離線也能用。

- 前端：React + TypeScript（Vite），推送到 `main` 後由 GitHub Actions 部署到 GitHub Pages
- 後端：Supabase（登入、資料庫、推播）

程式庫是公開的，只放程式。個人計畫、帳目和備份檔不要上傳。

## 資料怎麼存
資料先寫進裝置的 IndexedDB，登入後再和 Supabase 同步。同一筆在兩台裝置都改過時，最後修改的那次算數。沒有設定 Supabase 時，資料只留在這台裝置。

## 設定 Supabase
所有名稱都以 `kid_` 開頭，可以和其他工具共用一個專案。
1. 在 SQL Editor 執行 `supabase/setup.sql`。
2. 部署 `supabase/functions/kid-remind`，關閉 Verify JWT。排程用自己的密碼驗證，其他動作由函式檢查登入。
3. 在 SQL Editor 執行 `supabase/cron.sql`，每分鐘檢查一次提醒。
4. 在 Authentication 的 Users 新增帳號。App 只提供登入，不提供註冊。
5. 把專案網址和 publishable key 填進 `src/config.ts`。publishable key 可以公開；secret 或 service_role key 絕對不可放進來。

推播金鑰會在第一次開啟通知時自動產生，存在只有後端讀得到的 `kid_push_config`。

## 開發
```
npm install
npm run dev
npm test        # 日期與進度計算、推播加密、資料庫權限
npm run build
```
