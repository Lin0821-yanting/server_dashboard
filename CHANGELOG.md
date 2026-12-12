# Changelog

本專案採用 [Semantic Versioning (SemVer)](https://semver.org/) 語意化版本規範。

## [0.11.2] - 2026-12-13
### Improved & Fixed
- **改善「重新建置」無感問題與建置日誌可讀性（[AdminImagesPage.tsx](frontend/src/pages/AdminImagesPage.tsx)、[container_mgr.py](backend/app/services/container_mgr.py)）**：
  - 點擊卡片「立即建置 / 重新建置」時立即顯示按鈕載入中狀態，並**自動彈出即時「Dockerfile 建置日誌」視窗**（每 1.5 秒自動更新進度與狀態徽章），無論使用 Docker Build Cache 秒速完成或現場編譯數分鐘都能立刻看到過程與結果。
  - 後端建置日誌自動濾除 ANSI 終端色碼（如 `[91m` / `[0m`）與 `\r` 進度覆寫字元，並於建置完成後自動清理覆寫同 Tag 產生的懸空映像檔（`<none>`）。
- **編輯更換 Image Tag 時可選配同步刪除舊映像檔（[ImageTemplateModal.tsx](frontend/src/components/ImageTemplateModal.tsx)、[images.py](backend/app/routers/images.py)）**：
  - 編輯模板修改輸出 Tag 時，會清楚提示舊映像檔預設仍保留在硬碟，並提供「同時從工作站伺服器刪除舊映像檔」勾選框（若仍有容器綁定該舊 Tag 會安全防呆阻擋）。

## [0.11.1] - 2026-12-13
### Improved
- **全面優化 Dockerfile 編輯器配色、版面捲動體驗與 `FROM` 提示（[DockerfileEditor.tsx](frontend/src/components/DockerfileEditor.tsx)、[ImageTemplateModal.tsx](frontend/src/components/ImageTemplateModal.tsx)）**：
  - 改版為「左右雙欄寬版彈窗（`max-w-6xl`）」，右側編輯器滿版填滿可用高度，徹底消除原先外層彈窗與內層文字框雙捲軸（Double Scrollbar）互搶的問題。
  - 新增自研 Dockerfile 語法著色編輯器與行號欄：`FROM`（亮粉紅）、`RUN`/`CMD`（亮青藍）、`ENV`/`WORKDIR`/`EXPOSE`（琥珀金）、`# 註解`（柔灰斜體）、`<佔位提示>`（珊瑚紅標示）一目了然，取代原本單一黑綠終端色。
  - 移除 PyTorch 預設範例改為「通用基礎範本」，並加入與 `FROM` 第一行即時雙向連動的「基礎映像檔（`FROM` 要拉取的 Image）」輸入框與快速範例按鈕（`ubuntu:22.04`、`python:3.12-slim`、`debian:bookworm-slim`、`nvidia/cuda:12.8.0-devel-ubuntu22.04`）。

## [0.11.0] - 2026-12-12
### Added
- **管理者線上 Dockerfile 編輯器與自訂映像檔建置功能（[ImageTemplateModal.tsx](frontend/src/components/ImageTemplateModal.tsx)、[AdminImagesPage.tsx](frontend/src/pages/AdminImagesPage.tsx)）**：
  - 「映像檔模板管理」新增／編輯模板支援切換 **「從 Registry 拉取 (Pull)」** 與 **「自訂 Dockerfile 建置 (Build)」** 兩種來源。
  - 內建一鍵載入範本（PyTorch 2.7 + CUDA 12.8、Python 3.12 輕量開發、Ubuntu 22.04 系統開發）與快捷語法按鈕（`+ apt 系統套件`、`+ pip Python 套件`、`+ ENV 環境變數`），並支援直接在「儲存並建置 Image」或後續按「編輯」修改指令後「重新建置」。
- **後端 Dockerfile 持久化、串流建置引擎與建置日誌查詢（[container_mgr.py](backend/app/services/container_mgr.py)、[images.py](backend/app/routers/images.py)）**：
  - `image_templates` 新增 `dockerfile_content` 欄位（含自動資料庫遷移），並新增 `PATCH /api/images/{image_id}`、`POST /api/images/{image_id}/build` 與 `GET /api/images/{image_id}/build-logs` API。
  - 後端透過 Docker SDK 記憶體 tar context 即時執行 `docker build` 並串流解析 `Step X/Y` 進度百分比與建置日誌，前端可即時開啟「建置日誌」視窗追蹤每一步輸出與錯誤原因。

## [0.10.3] - 2026-12-12
### Fixed & Improved
- **防止容器刪除重建後發生 SSH `REMOTE HOST IDENTIFICATION HAS CHANGED` 衝突（[container_mgr.py](backend/app/services/container_mgr.py)、[models.py](backend/app/models.py)）**：
  - 新增 `AppSetting` 資料表與單調遞增 `next_port_cursor` 埠號配置機制：刪除舊容器後，新建容器不會立刻搶回剛釋放的舊 Port（例如 `:10016`），而是持續往後配發新埠號（2,500+ 次後才會繞回），避免與用戶本機 `known_hosts` 紀錄碰撞。
  - 為每個 SSH Port 建立獨立持久化 Ed25519 主機金鑰掛載目錄（`{host_workspace_root}/.ssh_host_keys/port_<port>` -> `/etc/ssh/lab_host_keys`），強制 `sshd` 固定使用該埠號專屬的 `HostKey /etc/ssh/ssh_host_ed25519_key`，即便日後重啟或同一 Port 複用也不會改變主機指紋。
- **前端容器卡片新增 Host key 衝突一鍵解決指令（[ContainerCard.tsx](frontend/src/components/ContainerCard.tsx)）**：
  - 在 SSH 連線資訊區塊下方提供展開式「SSH 出現 Host key changed / verification failed？」提示與一鍵複製 `ssh-keygen -R "[host]:port"` 指令。

## [0.10.2] - 2026-12-10
### Fixed
- **修正裸機映像檔（如 `ubuntu:22.04` / `24.04`）啟動時無法自動安裝 JupyterLab 的問題（[container_mgr.py](backend/app/services/container_mgr.py)）**：
  - 原開機啟動腳本必須先偵測到 `pip` 才會嘗試安裝 `jupyterlab`，導致沒有預裝 `pip` 的基礎系統映像檔（如 `ubuntu:22.04`）直接跳過 Jupyter 安裝、按鈕長時間停留於灰色「啟動中」。
  - 更新 `build_startup_command`：於背景啟動先起 `sshd` 讓 SSH 最快就緒，接著若缺少 `pip`/`pip3` 會自動透過 `apt-get install python3-pip` 補齊，並加上 `--break-system-packages` 相容備援與 `$HOME/.local/bin:/usr/local/bin` PATH 匯出，同時記錄失敗原因至 `/tmp/jupyter-install.log`。

## [0.10.1] - 2026-12-10
### Added & Fixed
- **新增映像檔模板「儲存並立即拉取」與頂部下載進度看板（[AdminImagesPage.tsx](frontend/src/pages/AdminImagesPage.tsx)）**：
  - 新增模板表單拆分為「僅儲存模板」與「儲存並立即拉取」雙按鈕，點選後會立即觸發背景拉取、自動跳轉至對應分類與頁數，並於頁面頂部顯示背景拉取即時進度條。
  - 支援前／後端自動去除模板名稱與 Docker Tag 前後空白字元（[images.py](backend/app/routers/images.py)）。
- **修正映像檔頁面點擊按鈕後觸發渲染錯誤（`insertBefore` / 瀏覽器翻譯衝擊 DOM）**：
  - 替「重新整理」、「同步伺服器映像檔」、「立即拉取」、「刪除」、狀態徽章、分類頁籤與分頁器（[Pagination.tsx](frontend/src/components/Pagination.tsx)）全面加上 `translate="no"` 與獨立 `<span>` 文字／圖示節點包裹，徹底避免瀏覽器自動翻譯改動文字節點後於狀態切換時引發 React `NotFoundError` 崩潰。

## [0.10.0] - 2026-12-10
### Added & Improved
- **左下角個人帳號入口與外觀設定中心（[SettingsPage.tsx](frontend/src/pages/SettingsPage.tsx)、[Layout.tsx](frontend/src/components/Layout.tsx)）**：
  - 將左側邊欄（及手機頂部導覽列）左下角帳號區塊改造為互動式入口卡片，點擊即可進入 `/settings` 查看個人帳號資訊、電子信箱、帳號狀態、CPU / RAM / 儲存空間配額使用率與 GPU 授權，並支援直接修改登入密碼。
  - 精簡側邊欄底部空間，不再於側邊欄直接佔位顯示 4 格色塊，改由專屬設定頁面進行完整預覽與個人化配置。
- **擴充至 8 款背景配色 × 6 款強調色（48 種自由搭配）**：
  - 深色夜幕系列新增 **森林暗夜（`forest-night`）**、**北歐灰藍（`nordic-slate`）**（連同原有極夜深藍、純淨極黑共 4 款）。
  - 亮色護眼系列新增 **清新薄荷（`mint-breeze`）**、**霧紫晨曦（`lavender-mist`）**（連同原有明亮晨光、護眼暖紙共 4 款）。
  - 新增 6 款可自由混搭的主強調色（科技靛藍、晴空湛藍、翡翠青綠、霓虹紫韻、琥珀暖金、珊瑚莓紅）。
- **排版尺寸與文字形式個人化（[ThemeContext.tsx](frontend/src/context/ThemeContext.tsx)、[index.css](frontend/src/index.css)）**：
  - 新增 4 段內容版面寬度（集中窄版 1024px／標準寬度 1280px／寬螢幕 1560px／全寬滿版）與 3 段留白密度（精簡緊湊／標準平衡／寬敞舒展）。
  - 新增 4 段全域文字尺寸（`14px` / `16px` / `17.5px` / `19px`）與 4 種文字字體形式（現代無襯線、柔和黑體、典雅襯線、工程等寬），設定自動儲存於 `localStorage`（`labws_appearance`）並首屏預載防閃爍。

## [0.9.0] - 2026-12-10
### Added & Improved
- **四組介面背景色彩主題與即時切換（[ThemeContext.tsx](frontend/src/context/ThemeContext.tsx)、[ThemeSwitcher.tsx](frontend/src/components/ThemeSwitcher.tsx)）**：
  - 提供 **極夜深藍（slate-dark）**、**純淨極黑（midnight）**、**明亮晨光（daylight）** 與 **護眼暖紙（warm-paper）** 四種主題，使用者選擇自動保存於 `localStorage`（`labws_theme`）。
  - 於 [index.html](frontend/index.html) 首屏注入預載入腳本避免畫面閃爍，並於側邊導覽列與登入頁（[LoginPage.tsx](frontend/src/pages/LoginPage.tsx)）提供即時主題切換器。
- **全站排版、圖表對比度與視覺層次優化（[index.css](frontend/src/index.css)）**：
  - 透過 Tailwind CSS v4 語意化色彩變數自動映射亮/暗模式卡片陰影、高對比標籤色彩、微光背景漸層、毛玻璃導覽列與細緻捲軸樣式。
  - 更新 [TelemetryCharts.tsx](frontend/src/components/TelemetryCharts.tsx) SVG 格線與座標文字改用 CSS 主題變數，並替日誌/終端輸出區塊加上獨立 `.terminal-surface` 深色保護樣式。
  - 修正按鈕與彈窗關閉圖示在亮色主題下的對比與懸停文字顯示（如密碼警告按鈕改為白字、`hover:text-slate-100`）。

## [0.8.1] - 2026-12-10
### Fixed & Changed
- **修正單一容器 GPU 顯存圖表游標與資料點對位偏移問題**：
  - [TelemetryCharts.tsx](frontend/src/components/TelemetryCharts.tsx) 改用 `svg.getScreenCTM().inverse()` 轉換滑鼠座標，並替跨雙欄寬圖表提供 `wide` 比例座標系（`960x210`），修正先前寬容器圖表兩側留白導致垂直準星與數值點水平錯位的問題。
- **優化手機版管理表格自適應排版**：
  - [AdminUsersPage.tsx](frontend/src/pages/AdminUsersPage.tsx) 與 [AdminAuditPage.tsx](frontend/src/pages/AdminAuditPage.tsx) 在手機寬度（`< 768px`）改採卡片式自適應排版，消除直排斷字與擠壓，桌面版維持表格檢視。
- **暫時移除通知整合設定介面**：
  - 依需求精簡儀表板與後端介面，移除網頁端「通知設定」彈窗與 SMTP Email 整合模組（保留 `.env` 選填 `ALERT_WEBHOOK_URL`）。

## [0.8.0] - 2026-12-10
### Added (P2 體驗加值)
- **容器即時 Log 串流（WebSocket）**：
  - 後端新增 `WS /api/containers/{container_id}/logs/ws`，支援實機 Docker `logs(stream=True, follow=True)` 增量串流與模擬模式即時心跳輸出。
  - 前端新增共用 [ContainerLogsModal.tsx](frontend/src/components/ContainerLogsModal.tsx)，提供即時串流／暫停切換、關鍵字即時過濾、自動捲動與一鍵複製。
- **單一容器即時資源圖表**：
  - 後端新增 `GET /api/containers/{container_id}/stats`（`ContainerStatsOut`），即時讀取該容器 CPU %、RAM GB、GPU VRAM MiB、PIDs 與網路 RX/TX MB。
  - 容器卡片新增「即時資源」按鈕與 [ContainerStatsModal.tsx](frontend/src/components/ContainerStatsModal.tsx)（每 2 秒採樣並以互動式 SVG 折線圖繪製單容器資源走勢）。
- **手機版響應式選單**：
  - [Layout.tsx](frontend/src/components/Layout.tsx) 新增行動裝置頂部導覽列與滑出式側邊選單抽屜（`< 768px` 自動切換），桌面版保留固定側邊欄。
- **通知整合管理介面（Discord / Slack Webhook & Email SMTP）**：
  - 新增 `NotificationSetting` 資料表與 `/api/monitor/notifications`、`POST /api/monitor/notifications/test` API，擴充 [notifier.py](backend/app/services/notifier.py) 支援 `smtplib` Email 寄送與事件開關。
  - 儀表板管理者頂部新增「通知設定」按鈕與 [NotificationSettingsModal.tsx](frontend/src/components/NotificationSettingsModal.tsx)，可直接於網頁設定並發送測試通知。

## [0.7.1] - 2026-12-10
### Improved
- 區分「管理者端」與「使用者端」的儀表板／容器卡片提示稱謂：
  - 一般使用者登入查看「即時狀態儀表板」與「我的可開發環境」時，屬於自己的 GPU 獨佔待機燈號、GPU 閒置警示、儲存空間超標警告、顯存進程與活躍容器標籤改以第二人稱「**你／你的容器**」顯示（其他同學帳號仍保留 `@username` 方便識別，且同學端不顯示他人儲存超標明細）。
  - 管理者端維持完整 `@username` 標示，方便統籌與溝通。

## [0.7.0] - 2026-12-10
### Added (P1 公平性與安全性)
- **GPU 獨佔閒置超時警示與自動停止**：
  - `containers` 新增 `gpu_idle_since` 欄位（含自動遷移）與 `evaluate_gpu_idle_policy` 策略評估（每 30 秒檢查一次）。
  - 獨佔 GPU 容器連續無 GPU 運算達 `GPU_IDLE_WARN_MINUTES`（預設 30 分鐘）即於儀表板與容器卡片提示警示；達 `GPU_IDLE_AUTO_STOP_MINUTES`（預設 60 分鐘）自動停止容器釋放 GPU 並寫入 `AUTO_STOP_IDLE_GPU` 稽核紀錄。
- **HTTPS 內網安全通道、登入限流與 CORS 白名單**：
  - [nginx/Dockerfile](nginx/Dockerfile) 與 [10-selfsigned-cert.sh](nginx/10-selfsigned-cert.sh) 於 Gateway 啟動時自動產出含工作站 IP SAN 的自簽憑證，於 `:8444` 提供 TLS 1.2/1.3 加密存取（避開既有的 Harbor `:8443`）並加上安全標頭。
  - 新增 [rate_limit.py](backend/app/services/rate_limit.py) 滑動視窗登入失敗限流器（`HTTP 429` + `Retry-After`），並將 FastAPI CORS 從 `*` 收斂為白名單 `get_cors_origins()`。
- **儲存空間超標強制阻擋與通知**：
  - 建立、啟動、重啟容器前強制檢查使用者與容器目錄實際空間用量；一旦超過配額（`ENFORCE_STORAGE_QUOTA_ON_START=true`）即以 `HTTP 409` 阻擋啟動，於儀表板與個人環境顯示警示橫幅，並支援選配 `ALERT_WEBHOOK_URL`（[notifier.py](backend/app/services/notifier.py)）發送 Discord/Slack 通知。
  - 於 [README.md](README.md) 補充 Loopback Image、XFS Project Quota 與目前無侵入超標阻擋方案之技術評估。

## [0.6.1] - 2026-12-10
### Added
- **全角色首次登入與密碼重設安全提醒**：
  - `users` 資料表新增 `must_change_password` 欄位（含現有 SQLite 自動遷移）：新建立的使用者帳號、以及管理者透過「編輯配額」重設密碼後，都會在登入後於全站頂部顯示「首次登入／重設後請修改密碼」安全警示橫幅與一鍵改密彈窗；成功更換新密碼後自動解除警示。
  - 管理者「使用者與資源配額管理」表格同步顯示每位使用者名下「容器已配 CPU / RAM / 儲存空間總計」與 `待改密` 狀態徽章。

## [0.6.0] - 2026-12-10
### Added & Fixed (P0 可靠性與真實環境防呆)
- **Docker 狀態背景同步（Reconcile）**：
  - 後端新增 `container_manager.reconcile_containers` 與每 15 秒背景對帳任務 `_docker_reconcile_loop`（並於容器列表／單筆查詢自動節流對帳），當工作站容器在終端機被手動停用、重啟、意外崩潰或刪除時，平台狀態會自動同步為 `running` / `restarting` / `stopped` / `missing`。
- **容器服務就緒偵測（Port Listening Probe）**：
  - `ContainerConnectionInfo` 新增 `ssh_ready`、`jupyter_ready`、`codeserver_ready`、`services_ready` 狀態欄位；真實環境下透過 `pid: "host"` 直接檢查容器 `/proc/<pid>/net/tcp*` 監聽埠（`22` / `8888` / `8080`）並提供 TCP 備援探測。
  - 前端 [ContainerCard](frontend/src/components/ContainerCard.tsx) 僅在對應服務實際就緒監聽後才開放連線與複製按鈕，未就緒時顯示「啟動中 / 初始化中」提示並每 4 秒自動無感輪詢更新。
- **預建自製基礎映像檔範本（[docker/lab-base.Dockerfile](docker/lab-base.Dockerfile)）**：
  - 預先封裝 `openssh-server`、`jupyterlab`、`code-server`、`git`、`vim`、`htop`、`tmux` 於 `pytorch/pytorch:2.7.1-cuda12.8-cudnn9-devel` 之上，避免每次開機現場 `apt-get + curl` 等待。
- **使用者總量配額檢查修補**：
  - `_validate_resource_limits` 改為加總該使用者名下**所有既有容器**的 CPU、RAM 與儲存空間配額（更新既有容器時自動排除自身），徹底防止透過建立多個容器繞過帳號總上限，並於 `UserSummary` 與建立容器視窗顯示已分配配額總計。
- **預設 `admin123` 強制改密提醒**：
  - `UserSummary` 回傳 `must_change_password` 旗標，若預設管理者帳號仍使用系統預設密碼，全站頂部將常駐安全警告橫幅並提供一鍵彈窗改密功能（同時禁止將預設帳號改回系統預設密碼）。

## [0.5.1] - 2026-12-10
### Fixed
- 修正左側導覽列在內容較長的頁面（如「即時狀態儀表板」、「映像檔模板管理」、「系統稽核日誌」）會被整頁高度往下撐開，導致左下角帳號資訊與「登出系統」按鈕被推到畫面最底端看不見的問題：
  - 將 [Layout.tsx](frontend/src/components/Layout.tsx) 左側邊欄改為 `sticky top-0 h-screen` 固定高度，導覽選單改為 `overflow-y-auto`，確保無論切換哪個分頁或捲動頁面，左下角目前登入帳號卡片始終固定可見。

## [0.5.0] - 2026-12-09
### Added
- 管理者「使用者與資源配額管理」新增 **「編輯配額」** 功能：
  - 可隨時調整已建立使用者的 **CPU 核心上限、RAM 上限、儲存空間上限、GPU 授權、角色權限、顯示名稱、Email、帳號狀態與重設密碼**（呼叫 `PATCH /api/users/{user_id}`）。
  - 後端新增防止管理者將目前登入帳號降級為一般使用者的保護。
- 管理者「全域容器與資源分配」新增 **「調整資源」** 功能（`PATCH /api/containers/{container_id}` 與 `<EditContainerModal />`）：
  - 在不刪除既有容器的前提下，直接調整容器的 **CPU 核心數、RAM 記憶體上限、儲存配額、GPU 分配模式（共享/獨佔）與備註**；真實環境下會透過 Docker `update` 即時套用 CPU 與記憶體上限，並受使用者最新配額上限保護。

## [0.4.0] - 2026-12-09
### Added
- 即時狀態儀表板新增互動式時間序列趨勢圖表（`TelemetryCharts`）：
  - 後端新增 `MetricSample` 資料表與每 30 秒自動採樣任務（自動保留最近 7 天資料）及 `GET /api/monitor/history` API（支援 `1h`、`6h`、`24h`、`7d` 查詢與自動降採樣）。
  - 儀表板支援一鍵切換 **「卡片總覽」**（原先精簡即時卡片）與 **「詳細趨勢圖表」**（並透過 `localStorage` 記憶偏好），避免畫面過於複雜。
  - 詳細趨勢模式提供 **GPU 顯存已用（MiB）**、**GPU 顯存剩餘（MiB）**、**GPU 運算使用率 & 溫度（% / °C）** 以及 **CPU & RAM 使用率（%）** 四張互動式折線／面積圖，支援 **即時（Live 2s）** 與 **1h / 6h / 24h / 7d 歷史模式**切換及滑鼠懸停檢視精確數值。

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
