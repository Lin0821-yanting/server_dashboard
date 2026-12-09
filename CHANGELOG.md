# Changelog

本專案採用 [Semantic Versioning (SemVer)](https://semver.org/) 語意化版本規範。

## [0.4.0] - 2026-12-09
### Added
- 即時狀態儀表板新增互動式時間序列趨勢圖表（`TelemetryCharts`）：
  - 後端新增 `MetricSample` 資料表與每 30 秒自動採樣任務（自動保留最近 7 天資料）及 `GET /api/monitor/history` API（支援 `1h`、`6h`、`24h`、`7d` 查詢與自動降採樣）。
  - 儀表板提供 **GPU 顯存已用（MiB）**、**GPU 顯存剩餘（MiB）**、**GPU 運算使用率 & 溫度（% / °C）** 以及 **CPU & RAM 使用率（%）** 四張互動式折線／面積圖，支援 **即時（Live 2s）** 與 **1h / 6h / 24h / 7d 歷史模式**切換及滑鼠懸停檢視精確數值。

## [0.3.2] - 2026-12-08
### Added
- 系統稽核日誌（`AdminAuditPage`）新增後端分頁與快速篩選功能：
  - 新增 `GET /api/audit/paged` API，支援 `page`、`page_size`、依使用者過濾（同時涵蓋該使用者自己的操作與管理者對其執行的帳號／容器操作）、依動作類型過濾與關鍵字搜尋。
  - 前端新增使用者下拉過濾器（並支援點擊列表內的 `@username` 快速過濾）、動作下拉過濾器、關鍵字搜尋與共用 `<Pagination />` 分頁器（10 / 20 / 50 筆）。

## [0.3.1] - 2026-12-08
### Improved
- 重新設計「映像檔模板管理」頁面為電商商品瀏覽風格：
  - 簡化頂部統計欄為 3 項核心指標：「伺服器本機映像檔」、「UI 已就緒 / 納管數量」、「容器正在使用中」，並移除原本不易理解的同步勾選框，改以單一「同步伺服器映像檔」按鈕直接匯入並自動分類。
  - 新增分類頁籤（`開發環境`、`使用中`、`待拉取`、`系統服務`、`全部`）、關鍵字搜尋、呈現方式切換（卡片網格 / 清單列表）以及分頁器（每頁 6 / 12 / 24 筆）。
  - 後端偵測並回傳每個映像檔目前綁定的工作站容器清單（`used_by_containers`），在卡片與列表顯示「使用中」徽章。
- 修正刪除失敗時錯誤訊息被彈窗遮住、只看到畫面晃動的問題：將錯誤訊息直接顯示於確認刪除彈窗內部，並預先提示目前仍綁定的容器名稱（即使容器已停止也須先移除該容器）。

## [0.3.0] - 2026-12-08
### Added
- 新增「同步伺服器 Docker 映像檔」功能（`POST /api/images/sync` 與 `GET /api/images/host-summary`）：
  - 管理者介面「映像檔模板管理」現在會顯示工作站 Docker 現有映像檔總數與總大小，並可一鍵同步匯入尚未納管的現有映像檔（支援選擇是否包含 Harbor / 平台基礎服務映像檔）。
  - 映像檔卡片新增顯示各映像檔佔用容量（GB）。
- 新增「刪除模板時可選擇是否同步從伺服器刪除實體映像檔（`docker rmi`）」確認彈窗：預設僅移除平台模板，勾選後才會執行 `docker rmi`（且若工作站有任何容器仍在使用該映像檔會自動安全阻擋）。

## [0.2.1] - 2026-12-08
### Changed
- 移除使用者「我的可開發環境」頁面的工作區總資料碟剩餘空間面板，僅保留使用者自己的硬碟空間使用量與配額進度條（工作區總資料碟剩餘空間僅顯示於管理者介面）。

## [0.2.0] - 2026-12-08
### Added
- 新增工作區資料碟（`/data`）與使用者硬碟空間監控功能：
  - 後端新增 `StorageService` 與 `/api/monitor/storage` API，並於 `/api/monitor/status`、`/api/users` 與 `/api/containers` 回傳資料碟剩餘空間及各使用者／容器實際目錄用量（含 10 秒快取與防 symlink 遞迴掃描）。
  - 管理者介面（「使用者與配額管理」、「容器與資源分配」與「即時狀態儀表板」）新增工作區資料碟剩餘空間橫幅與每位使用者的實際磁碟用量進度條及超標警示。
  - 使用者介面（「我的可開發環境」）新增個人硬碟空間使用量卡片與容器個別用量顯示。

## [0.1.4] - 2026-12-07
### Fixed
- 修正容器啟動腳本因背景符號 `& &&` 導致 `/bin/bash` 語法錯誤使容器反覆重啟、`sshd` 與 `code-server` 無法啟動的問題，並新增腳本語法測試。
- 修正複製按鈕切換圖示與文字時因 DOM 節點直接並排（或瀏覽器翻譯外掛改動文字節點）觸發 React `NotFoundError: insertBefore` 錯誤的問題。
- 調整預設 PyTorch 映像檔推薦為 CUDA 12.8（`pytorch/pytorch:2.7.1-cuda12.8-cudnn9-devel`），以支援工作站的 NVIDIA RTX PRO 4500 Blackwell 架構。

## [0.1.3] - 2026-12-07
### Fixed
- 修正透過區網 HTTP（如 `http://192.168.x.x:8080`）開啟平台時因瀏覽器安全限制導致 `navigator.clipboard` 失效、無法點擊複製 SSH 指令的問題，新增 `document.execCommand("copy")` 相容備援方案。
- 修正工作站狀態燈號誤判：當容器設定為「GPU 獨佔」但實際 GPU/CPU/VRAM 尚未進入高負載時，狀態改顯示為「已鎖定 GPU 獨佔（@使用者 待機中 — 目前無高負載運算）」而非直接誤報高負載訓練。
- 修正容器內缺乏 `openssh-server` 與 `code-server` 導致 SSH / Web VS Code 連線 `Connection refused` 的問題：建立真實容器時會自動安裝並啟動 `sshd` 與 `code-server`，同時為每個容器產生專屬 `ssh_password` 顯示於卡片供複製登入（同步自動補齊現有 SQLite 資料表欄位）。
- 新增全域 React `ErrorBoundary`，避免意外渲染錯誤造成頁面全黑無法操作。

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
