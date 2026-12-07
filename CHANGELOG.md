# Changelog

本專案採用 [Semantic Versioning (SemVer)](https://semver.org/) 語意化版本規範。

## [0.1.2] - 2026-12-07
### Fixed
- 修正前端 Nginx 缺少 SPA Fallback（`try_files $uri $uri/ /index.html`）導致在子路徑按 `F5` 重新整理出現 `404 Not Found` 的問題。
- 修正映像檔 Pull 進度不可見問題：後端改以串流方式讀取 Docker Registry 拉取進度（下載量 GB、百分比與錯誤訊息），前端每 2 秒自動輪詢顯示進度條並在重新整理後仍可維持狀態顯示。

## [0.1.1] - 2026-12-07
### Fixed
- 修正拉取大型 GPU Docker 映像檔時同步阻塞請求導致 Nginx 回傳 `HTTP 504 Gateway Timeout` 的問題：
  - 將 [nginx.conf](nginx/nginx.conf) API 代理逾時提高至 `600s`。
  - 後端映像檔拉取改為背景非同步執行，並於列表 API 同步工作站真實 Docker 映像檔狀態。
  - 若映像檔尚未拉取完成即建立容器，回傳明確的 `409` 提示而非卡死連線。
- 修正模擬模式下點擊 JupyterLab / Web VS Code 連結產生拒絕連線的問題，改為導向互動式模擬工作區預覽頁。
- 修正真實 Docker 容器啟動指令，自動於背景啟動 `sshd`、`jupyter lab` 與 `code-server`。

### Added
- 新增 GitHub Actions CI/CD 工作流程（`.github/workflows/ci-cd.yml`），支援雲端自動測試與 Self-hosted Runner 自動部署。

## [0.1.0] - 2026-12-06
### Added
- 初始 MVP 版本發布：
  - FastAPI 後端與 RBAC 登入驗證（Admin / User）。
  - 即時硬體資源監控儀表板（CPU / RAM / Disk / RTX 4500 GPU & VRAM，支援 WebSocket 即時推播）。
  - 管理者帳號與配額管理、映像檔模板管理、圖形化容器分配精靈、稽核日誌。
  - 使用者個人環境管理、容器啟停控制、日誌檢視與 SSH/Jupyter 連線入口。
