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
   平台將透過 Nginx Gateway 對外提供服務於 Port `8080`（`http://<工作站IP>:8080`）。

### 選配：預建極速基礎映像檔（免除每次開機現場 apt-get / curl）
若希望同學建立的容器秒級就緒、無需於首次開機時才安裝 `openssh-server`、`jupyterlab` 與 `code-server`，可先於工作站建置預裝映像檔並在「映像檔模板管理」新增納管：
```bash
docker build -t lab-pytorch:2.7-cuda12.8 -f docker/lab-base.Dockerfile docker
```
