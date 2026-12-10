import { useEffect, useState } from "react";
import { Activity, RefreshCw, X } from "lucide-react";
import { api } from "../api/client";
import type { ContainerItem, ContainerStatsOut, MetricPoint } from "../types";
import { TimeSeriesCard } from "./TelemetryCharts";

interface ContainerStatsModalProps {
  container: ContainerItem;
  onClose: () => void;
}

function statsToPoint(s: ContainerStatsOut): MetricPoint {
  return {
    timestamp: s.timestamp,
    cpu_percent: s.cpu_percent,
    ram_used_gb: s.ram_used_gb,
    ram_total_gb: s.ram_limit_gb,
    ram_percent: s.ram_percent,
    gpu_util_percent: 0,
    gpu_vram_used_mb: s.gpu_vram_used_mb,
    gpu_vram_free_mb: 0,
    gpu_vram_total_mb: 0,
    gpu_temp_c: null,
  };
}

export function ContainerStatsModal({ container, onClose }: ContainerStatsModalProps) {
  const [latest, setLatest] = useState<ContainerStatsOut | null>(null);
  const [points, setPoints] = useState<MetricPoint[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const pull = async () => {
      try {
        const res = await api.getContainerStats(container.id);
        if (!active) return;
        setLatest(res);
        setPoints((prev) => [...prev.slice(-59), statsToPoint(res)]);
        setError(null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "無法讀取容器統計");
      }
    };

    void pull();
    const timer = window.setInterval(() => void pull(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [container.id]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-5xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Activity className="w-5 h-5 text-indigo-400" />
              單一容器即時資源圖表：{container.name}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              每 2 秒即時採樣 · 配額上限 {container.cpu_limit} CPU / {container.ram_limit_gb} GB RAM
              {container.gpu_mode !== "none" ? ` · GPU (${container.gpu_mode})` : " · 僅限 CPU"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-sm text-rose-300">
              {error}
            </div>
          )}

          {!latest ? (
            <div className="flex items-center justify-center gap-2 py-12 text-slate-400 text-sm">
              <RefreshCw className="w-4 h-4 animate-spin" />
              正在擷取容器即時效能指標...
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">CPU 使用率</div>
                  <div className="text-xl font-bold text-sky-300 mt-1">
                    {latest.cpu_percent.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-slate-500">上限 {latest.cpu_limit} Cores</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">記憶體使用量</div>
                  <div className="text-xl font-bold text-amber-300 mt-1">
                    {latest.ram_used_gb} / {latest.ram_limit_gb} GB
                  </div>
                  <div className="text-[11px] text-slate-500">{latest.ram_percent.toFixed(1)}%</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">容器 GPU 顯存</div>
                  <div className="text-xl font-bold text-violet-300 mt-1">
                    {latest.gpu_vram_used_mb} MiB
                  </div>
                  <div className="text-[11px] text-slate-500">PID 數量：{latest.pids}</div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="text-xs text-slate-400">網路累計 I/O</div>
                  <div className="text-base font-bold text-emerald-300 mt-1">
                    ↓ {latest.net_rx_mb} MB
                  </div>
                  <div className="text-[11px] text-slate-400">↑ {latest.net_tx_mb} MB</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <TimeSeriesCard
                  title="容器 CPU 使用率"
                  unit="%"
                  points={points}
                  maxY={100}
                  series={[
                    {
                      key: "cpu",
                      label: "CPU %",
                      color: "#38bdf8",
                      fillColor: "rgba(56, 189, 248, 0.16)",
                      getValue: (p) => p.cpu_percent,
                    },
                  ]}
                />

                <TimeSeriesCard
                  title="容器記憶體使用量"
                  unit="GB"
                  points={points}
                  maxY={Math.max(container.ram_limit_gb, 1)}
                  series={[
                    {
                      key: "ram",
                      label: "RAM",
                      color: "#fb923c",
                      fillColor: "rgba(251, 146, 60, 0.18)",
                      getValue: (p) => p.ram_used_gb,
                    },
                  ]}
                />

                {container.gpu_mode !== "none" && (
                  <div className="lg:col-span-2">
                    <TimeSeriesCard
                      wide
                      title="容器 GPU 顯存佔用"
                      unit="MiB"
                      points={points}
                      series={[
                        {
                          key: "vram",
                          label: "VRAM",
                          color: "#a78bfa",
                          fillColor: "rgba(167, 139, 250, 0.2)",
                          getValue: (p) => p.gpu_vram_used_mb,
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
