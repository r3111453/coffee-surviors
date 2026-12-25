# GitHub Pages：Coffee Survivors 單機網頁版

## 遊戲入口
完成首次啟用並部署後：https://r3111453.github.io/coffee-surviors/

## 首次啟用（儲存庫擁有者操作一次）
1. 打開儲存庫 Settings → Pages。
2. 在 Build and deployment 的 Source 選 GitHub Actions。
3. 打開 Actions → Publish Coffee Survivors (static single-player)。
4. 若先前執行失敗，點 Run workflow，選 master，再按 Run workflow。
5. Deploy 步驟顯示 success 後，打開遊戲網址。

## 目前範圍
- 原版 client/index.html 及 Python／Node.js／PostgreSQL 多人伺服器維持原狀。
- 新增根目錄 index.html：完全不需要後端的單人生存遊戲原型。
- 具備 6 職業、5 張地圖、移動、自動攻擊、升級、Zeny、永久強化、本機存檔。
- 沿用 client/assets/sprites 魔物素材，但戰鬥數值、系統和劇情並非完全等同原版。
- 不支援多人、雲端帳號、玩家交易、原版後台或原版角色存檔匯入。
- 進度儲存在瀏覽器 localStorage，請使用遊戲中的「匯出存檔」功能備份。

## 測試結果
- JavaScript 語法：通過。
- 模擬瀏覽器元件的啟動、19 秒遊戲循環、暫停、存檔與恢復：通過。
- 尚未在正式 GitHub Pages 網頁完成真實瀏覽器視覺驗收。

部署設定：.github/workflows/deploy-pages.yml
