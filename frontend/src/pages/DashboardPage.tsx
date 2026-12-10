import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Bell, CheckCircle2, Flame, LayoutGrid, LineChart, Monitor, RefreshCw } from "lucide-react";
import { api, createMonitorWebSocket, getStoredToken } from "../api/client";
import { NotificationSettingsModal } from "../components/NotificationSettingsModal";
import { ResourceCharts } from "../components/ResourceCharts";
import { TelemetryCharts } from "../components/TelemetryCharts";
import { useAuth } from "../context/AuthContext";
import type { HistoryRange, MetricPoint, WorkstationStatus } from "../types";

const STATE_BADGE = {
  idle: {
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    icon: CheckCircle2,
  },
  light: {
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    icon: Activity,
  },
  busy: {
    cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    icon: Flame,
  },
};

type DashboardViewMode = "cards" | "charts";

const DASHBOARD_VIEW_STORAGE_KEY = "labws_dashboard_view_mode";

function loadSavedViewMode(): DashboardViewMode {
  try {
    return window.localStorage.getItem(DASHBOARD_VIEW_STORAGE_KEY) === "charts" ? "charts" : "cards";
  } catch {
    return "cards";
  }
}

function snapToMetricPoint(snap: WorkstationStatus): MetricPoint {
  const gpu = snap.gpus[0];
  const vramUsed = gpu?.vram_used_mb ?? 0;
  const vramTotal = gpu?.vram_total_mb ?? 0;
  return {
    timestamp: snap.timestamp,
    cpu_percent: snap.cpu.usage_percent,
    ram_used_gb: snap.memory.used_gb,
    ram_total_gb: snap.memory.total_gb,
    ram_percent: snap.memory.usage_percent,
    gpu_util_percent: gpu?.utilization_percent ?? 0,
    gpu_vram_used_mb: vramUsed,
    gpu_vram_free_mb: Math.max(0, vramTotal - vramUsed),
    gpu_vram_total_mb: vramTotal,
    gpu_temp_c: gpu?.temperature_c ?? null,
  };
}

export function DashboardPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState<WorkstationStatus | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [gpuHistory, setGpuHistory] = useState<number[]>([]);
  const [livePoints, setLivePoints] = useState<MetricPoint[]>([]);
  const [historyPoints, setHistoryPoints] = useState<MetricPoint[]>([]);
  const [viewMode, setViewMode] = useState<DashboardViewMode>(loadSavedViewMode);
  const [chartRange, setChartRange] = useState<HistoryRange>("live");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleViewModeChange = (mode: DashboardViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(DASHBOARD_VIEW_STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  };

  const pushSnapshot = useCallback((snap: WorkstationStatus) => {
    setStatus(snap);
    setCpuHistory((prev) => [...prev.slice(-29), snap.cpu.usage_percent]);
    const gpuUtil = snap.gpus[0]?.utilization_percent ?? 0;
    setGpuHistory((prev) => [...prev.slice(-29), gpuUtil]);
    setLivePoints((prev) => [...prev.slice(-89), snapToMetricPoint(snap)]);
  }, []);

  const loadHistory = useCallback(async (range: "1h" | "6h" | "24h" | "7d") => {
    setHistoryLoading(true);
    try {
      const res = await api.getMonitorHistory(range);
      setHistoryPoints(res.points);
    } catch {
      // keep existing points on transient fetch error
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode !== "charts" || chartRange === "live") return;
    void loadHistory(chartRange);
    const timer = window.setInterval(() => {
      void loadHistory(chartRange);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [viewMode, chartRange, loadHistory]);

  useEffect(() => {
    let active = true;
    void api
      .getMonitorStatus()
      .then((snap) => {
        if (active) pushSnapshot(snap);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "無法載入監控資訊");
      });

    const token = getStoredToken();
    let ws: WebSocket | null = null;
    if (token) {
      ws = createMonitorWebSocket(token, (snap) => {
        if (active) pushSnapshot(snap);
      });
    }

    const fallbackInterval = window.setInterval(() => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        void api.getMonitorStatus().then((snap) => {
          if (active) pushSnapshot(snap);
        });
      }
    }, 4000);

    return () => {
      active = false;
      ws?.close();
      window.clearInterval(fallbackInterval);
    };
  }, [pushSnapshot]);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-rose-300">
        {error}
      </div>
    );
  }

  if (!status) {
    return (
      <div className="flex items-center gap-2 text-slate-400 py-12 justify-center">
        <RefreshCw className="w-4 h-4 animate-spin" />
        正在連線工作站即時監控...
      </div>
    );
  }

  const badge = STATE_BADGE[status.overall_state];
  const BadgeIcon = badge.icon;
  const primaryGpu = status.gpus[0];
  const isUserView = user?.role !== "admin";
  const selfTag = user ? `@${user.username}` : "";

  const displayStateLabel =
    isUserView && selfTag && status.state_label.includes(selfTag)
      ? status.state_label.split(selfTag).join("你")
      : status.state_label;

  const displayGpuIdleAlerts = (status.gpu_idle_alerts ?? []).map((msg) => {
    if (isUserView && selfTag && msg.includes(`(${selfTag})`)) {
      return `你的容器 ${msg.replace(` (${selfTag})`, "")}`;
    }
    return msg;
  });

  const rawOverQuota = status.storage_over_quota_users ?? [];
  const selfOverQuotaEntry = selfTag
    ? rawOverQuota.find((entry) => entry.startsWith(`${selfTag} `) || entry === selfTag)
    : undefined;
  const displayOverQuotaText = isUserView
    ? selfOverQuotaEntry
      ? `你的儲存空間已超出帳號配額（${selfOverQuotaEntry.replace(`${selfTag} `, "")}），系統已限制你啟動或建立新容器，請清理 /workspace 後再試。`
      : null
    : rawOverQuota.length > 0
    ? `${rawOverQuota.join("、")} 已超出帳號配額，系統已限制其啟動／建立新容器。`
    : null;

  return (
    <div className="space-y-6">
      {/* Header & Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <Monitor className="w-6 h-6 text-indigo-400" />
            {status.workstation_name}
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            運行模式：
            <span className="font-mono text-slate-300 ml-1">
              {status.mode === "real" ? "Docker + NVIDIA Runtime (Live)" : "模擬模式 (開發預覽)"}
            </span>
            <span className="mx-2">·</span>
            運行中容器：{status.running_containers_count} / {status.total_containers_count}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user?.role === "admin" && (
            <button
              type="button"
              onClick={() => setShowNotifications(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-slate-700 bg-slate-900/90 hover:bg-slate-800 text-xs font-medium text-slate-200 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5 text-indigo-400" />
              通知設定
            </button>
          )}
          <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium ${badge.cls}`}>
            <BadgeIcon className="w-4 h-4" />
            {displayStateLabel}
          </div>
        </div>
      </div>

      {displayGpuIdleAlerts.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-amber-300">GPU 獨佔閒置超時警告</div>
            {displayGpuIdleAlerts.map((msg) => (
              <div key={msg}>{msg}</div>
            ))}
          </div>
        </div>
      )}

      {displayOverQuotaText && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-rose-300">儲存空間超標鎖定警示：</span>
            {displayOverQuotaText}
          </div>
        </div>
      )}

      {/* Resource Overview / Detailed Time-Series View */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-900/90 p-1"
              role="group"
              aria-label="資源展示模式切換"
            >
              <button
                type="button"
                onClick={() => handleViewModeChange("cards")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === "cards"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                卡片總覽
              </button>
              <button
                type="button"
                onClick={() => handleViewModeChange("charts")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === "charts"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <LineChart className="w-3.5 h-3.5" />
                詳細趨勢圖表
              </button>
            </div>

            <span className="text-xs text-slate-400">
              {viewMode === "cards"
                ? "精簡即時總覽（每 2 秒更新）"
                : chartRange === "live"
                ? "即時細節走勢（每 2 秒更新，支援懸停檢視數值）"
                : "歷史資源趨勢（後端每 30 秒採樣記錄，支援懸停檢視數值）"}
            </span>
          </div>

          {viewMode === "charts" && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "live", label: "即時 (Live)" },
                  { id: "1h", label: "最近 1 小時" },
                  { id: "6h", label: "最近 6 小時" },
                  { id: "24h", label: "當日 (24h)" },
                  { id: "7d", label: "最近 7 天" },
                ] as { id: HistoryRange; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChartRange(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    chartRange === opt.id
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              {chartRange !== "live" && (
                <button
                  type="button"
                  disabled={historyLoading}
                  onClick={() => void loadHistory(chartRange)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${historyLoading ? "animate-spin" : ""}`} />
                  更新
                </button>
              )}
            </div>
          )}
        </div>

        {viewMode === "cards" ? (
          <ResourceCharts status={status} cpuHistory={cpuHistory} gpuHistory={gpuHistory} />
        ) : (
          <TelemetryCharts
            points={chartRange === "live" ? livePoints : historyPoints}
            vramTotalMb={primaryGpu?.vram_total_mb ?? 32768}
            gpuName={primaryGpu?.name ?? "GPU"}
            showDateOnAxis={chartRange === "24h" || chartRange === "7d"}
          />
        )}
      </div>

      {/* GPU Processes & Active Containers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">
            GPU 顯存佔用進程 ({primaryGpu?.name ?? "GPU"})
          </h3>
          {primaryGpu && primaryGpu.processes.length > 0 ? (
            <div className="space-y-2.5">
              {primaryGpu.processes.map((proc) => (
                <div
                  key={`${proc.pid}-${proc.container_name ?? "host"}`}
                  className="flex items-center justify-between rounded-lg bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <div className="font-medium text-slate-200">
                      {proc.container_name ? (
                        <>
                          {proc.container_name}{" "}
                          <span className="text-xs text-indigo-300">
                            {isUserView && proc.owner_username === user?.username
                              ? "(你的容器)"
                              : `(@${proc.owner_username})`}
                          </span>
                        </>
                      ) : (
                        proc.process_name
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      PID: {proc.pid} · {proc.process_name}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-violet-300 bg-violet-500/15 border border-violet-500/30 px-2.5 py-1 rounded-md">
                    {proc.used_vram_mb} MB
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-slate-500 py-8 text-center border border-dashed border-slate-800 rounded-lg">
              目前無任何運算進程佔用 GPU VRAM
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <h3 className="text-sm font-semibold text-slate-200 mb-3">
            目前活躍運行中的開發容器
          </h3>
          {status.active_containers.length > 0 ? (
            <div className="space-y-2.5">
              {status.active_containers.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg bg-slate-950/70 border border-slate-800 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <div className="font-medium text-slate-200">
                      {c.name}{" "}
                      <span className="text-xs text-slate-400">
                        {isUserView && c.owner_username === user?.username
                          ? "— 你（目前使用中）"
                          : `— ${c.owner_display_name} (@${c.owner_username})`}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {c.image_name} · {c.cpu_limit} CPU / {c.ram_limit_gb} GB RAM
                    </div>
                  </div>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full border ${
                      c.gpu_mode === "exclusive"
                        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                        : c.gpu_mode === "shared"
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : "bg-slate-800 text-slate-400 border-slate-700"
                    }`}
                  >
                    {c.gpu_mode === "exclusive"
                      ? "GPU 獨佔"
                      : c.gpu_mode === "shared"
                      ? "GPU 共享"
                      : "CPU"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-slate-500 py-8 text-center border border-dashed border-slate-800 rounded-lg">
              目前沒有任何運行中的使用者容器，工作站完全閒置
            </div>
          )}
        </div>
      </div>

      {status.mode === "simulation" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <span>
            目前偵測不到本機 Docker Engine 或 NVIDIA NVML 驅動，系統自動以「模擬模式」呈現 RTX 4500 與容器狀態（CPU / RAM / 磁碟仍為本機真實數據）。部署至 Ubuntu 工作站後將自動切換為即時 Docker + GPU 控制。
          </span>
        </div>
      )}
      {showNotifications && (
        <NotificationSettingsModal onClose={() => setShowNotifications(false)} />
      )}
    </div>
  );
}
