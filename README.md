# LabWorkstation Manager — 實驗室工作站資源與容器管理平台

針對單台高效能工作站（**Intel Core i7-14700 + NVIDIA RTX 4500**）所設計的實驗室資源監控與 Docker/GPU 容器管理平台。

## 核心功能

### 所有成員（即時狀態儀表板）
- **即時資源監控（WebSocket 每 2 秒更新）**：CPU 使用率、RAM 記憶體、磁碟空間、RTX 4500 GPU 運算使用率、VRAM 佔用量、溫度與功耗。
- **GPU 佔用進程追蹤**：顯示目前佔用 VRAM 的 PID、對應容器與使用者，以及所有活躍運行中的開發容器。
- **工作站狀態燈號**：自動判定「閒置中 / 輕量使用中 / 高負載訓練中」。

### 使用者（同學端）
- **我的開發環境**：檢視個人配額與已分配容器，自行啟動、停止、重啟或查看容器日誌。
- **一鍵取得開發入口**：自動顯示專屬 **SSH 連線指令**、**JupyterLab URL（含 Token）**、**Web VS Code (code-server)** 與 TensorBoard Port。

### 管理者（Admin 端）
- **使用者與配額管理**：建立/編輯/停用帳號，設定個人 CPU、RAM、磁碟與 GPU 授權上限。
- **圖形化容器與資源分配**：指定使用者與映像檔模板，設定 CPU 核心數、RAM 上限、`--shm-size`（避免 PyTorch DataLoader 錯誤）、共用資料集唯讀掛載（`/datasets`）與 GPU 模式（獨佔訓練 / 共享掛載 / 僅限 CPU）。
- **映像檔模板與系統稽核日誌**：管理標準開發映像檔與檢視所有帳號與容器操作紀錄。

---

## 本機開發預覽（Windows / macOS / Linux）

當本機未安裝 Docker Engine 或 NVIDIA GPU 時，後端預設 (`DOCKER_MODE=auto`) 會自動切換為**模擬模式（Simulation Mode）**，可完整體驗帳號管理、配額驗證、GPU 獨佔鎖定與即時儀表板。

### 1. 啟動後端 (FastAPI)
```bash
cd backend
# Windows: .venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
uvicorn app.main:app --reload --port 8000
```

### 2. 啟動前端 (Vite + React)
```bash
cd frontend
npm install
npm run dev
```
開啟瀏覽器前往 `http://localhost:5173`，預設管理員帳號為 `admin` / `admin123`。

### 3. 執行後端測試
```bash
cd backend
pytest tests -v
```

---

## Ubuntu 工作站正式部署指南

1. **安裝前置需求**：確認工作站（建議 Ubuntu 22.04 / 24.04 LTS）已安裝 NVIDIA Driver、Docker Engine 與 **NVIDIA Container Toolkit**。
2. **建立工作區目錄**：
   ```bash
   sudo mkdir -p /lab_data/users /lab_data/datasets
   ```
3. **設定環境變數**：
   ```bash
   cp .env.example .env
   # 編輯 .env，填入工作站區網 IP (HOST_PUBLIC_ADDRESS) 與安全密碼
   ```
4. **啟動平台**：
   ```bash
   docker compose up -d --build
   ```
   平台將透過 Nginx Gateway 對外提供 HTTP（`http://<工作站IP>:8080`）與 HTTPS（`https://<工作站IP>:8444`，啟動時自動簽發含工作站 IP SAN 的自簽憑證，亦可替換 `./nginx/certs/server.crt` 與 `server.key`；預設使用 `8444` 以避開常見服務如 Harbor `8443`）。

### 選配：預建極速基礎映像檔（免除每次開機現場 apt-get / curl）
若希望同學建立的容器秒級就緒、無需於首次開機時才安裝 `openssh-server`、`jupyterlab` 與 `code-server`，可先於工作站建置預裝映像檔並在「映像檔模板管理」新增納管：
```bash
docker build -t lab-pytorch:2.7-cuda12.8 -f docker/lab-base.Dockerfile docker
```

---

## P1 公平性與安全性機制說明

1. **GPU 獨佔閒置警示與自動釋放**：
   - 當「GPU 獨佔訓練」容器連續無 GPU 運算超過 `GPU_IDLE_WARN_MINUTES`（預設 30 分鐘），儀表板與容器卡片顯示閒置警告；超過 `GPU_IDLE_AUTO_STOP_MINUTES`（預設 60 分鐘）將自動停止容器釋放 GPU 並寫入稽核日誌。
2. **HTTPS、登入限流與 CORS 白名單**：
   - `/api/auth/login` 啟用滑動視窗失敗限流（預設 5 分鐘內失敗 8 次回傳 `HTTP 429`）；CORS 改採 `.env` 白名單（`CORS_ALLOWED_ORIGINS`）＋ `HOST_PUBLIC_ADDRESS` 顯式來源，不再開放全域 `*`。
3. **儲存配額硬限制評估（Loopback vs XFS Quota vs 超標阻擋）**：
   - **Loopback 虛擬磁碟檔（`.img` + `mount -o loop`）**：雖可實現硬上限，但須特權掛載、`resize2fs` 線上擴容風險高，且與目前 v0.5.0「動態編輯擴容」衝突，維護成本高。
   - **XFS Project Quota（`xfs_quota`）**：效能最佳的原生效能硬限制，但前提是 `/data`（`/dev/sda1`）須為 `xfs` 且以 `prjquota` 掛載（若現為 `ext4` 則無法直接無痛轉換，不可在已有資料的硬碟上直接重新格式化）。可先於工作站執行 `df -T /data` 確認；若未來重整磁碟為 XFS，即可無縫搭配 `xfs_quota -x -c 'limit -p bhard=...'`。
   - **現階段零風險落地方案（已實作）**：不更動 `/data` 檔案系統，於建立／啟動／重啟容器時即時核對實際用量，一旦超標直接阻擋啟動（`HTTP 409`）、於儀表板與個人頁常駐紅字警示，並支援透過 `ALERT_WEBHOOK_URL` 自動發送通知。
