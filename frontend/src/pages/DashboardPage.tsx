import { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Flame, Monitor, RefreshCw } from "lucide-react";
import { api, createMonitorWebSocket, getStoredToken } from "../api/client";
import { ResourceCharts } from "../components/ResourceCharts";
import type { WorkstationStatus } from "../types";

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

export function DashboardPage() {
  const [status, setStatus] = useState<WorkstationStatus | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [gpuHistory, setGpuHistory] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const pushSnapshot = (snap: WorkstationStatus) => {
    setStatus(snap);
    setCpuHistory((prev) => [...prev.slice(-29), snap.cpu.usage_percent]);
    const gpuUtil = snap.gpus[0]?.utilization_percent ?? 0;
    setGpuHistory((prev) => [...prev.slice(-29), gpuUtil]);
  };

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
  }, []);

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

        <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium ${badge.cls}`}>
          <BadgeIcon className="w-4 h-4" />
          {status.state_label}
        </div>
      </div>

      {/* Live Resource Cards */}
      <ResourceCharts status={status} cpuHistory={cpuHistory} gpuHistory={gpuHistory} />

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
                          <span className="text-xs text-indigo-300">(@{proc.owner_username})</span>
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
                        — {c.owner_display_name} (@{c.owner_username})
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
    </div>
  );
}
