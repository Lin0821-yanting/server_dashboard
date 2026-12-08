import { Cpu, HardDrive, MemoryStick, Zap } from "lucide-react";
import type { WorkstationStatus } from "../types";

interface ResourceChartsProps {
  status: WorkstationStatus;
  cpuHistory: number[];
  gpuHistory: number[];
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) return null;
  const max = 100;
  const width = 160;
  const height = 36;
  const points = data
    .map((v, i) => {
      const x = (i / Math.max(data.length - 1, 1)) * width;
      const y = height - (Math.min(Math.max(v, 0), max) / max) * height;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-9 overflow-visible">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function ProgressBar({ percent, barClass }: { percent: number; barClass: string }) {
  const clamped = Math.min(Math.max(percent, 0), 100);
  return (
    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-500 ${barClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function ResourceCharts({ status, cpuHistory, gpuHistory }: ResourceChartsProps) {
  const gpu = status.gpus[0];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
      {/* GPU Card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-emerald-400" />
              GPU 運算使用率
            </span>
            {gpu?.temperature_c != null && (
              <span className="text-xs text-slate-400">{gpu.temperature_c}°C</span>
            )}
          </div>
          <div className="text-2xl font-bold text-slate-100">
            {gpu ? `${gpu.utilization_percent.toFixed(1)}%` : "N/A"}
          </div>
          <div className="text-xs text-slate-400 mt-0.5 truncate" title={gpu?.name}>
            {gpu?.name ?? "未偵測到 GPU"}
          </div>
        </div>
        <div className="mt-3 space-y-2">
          <Sparkline data={gpuHistory} color="#34d399" />
          <ProgressBar
            percent={gpu?.utilization_percent ?? 0}
            barClass={
              (gpu?.utilization_percent ?? 0) > 80 ? "bg-rose-500" : "bg-emerald-500"
            }
          />
        </div>
      </div>

      {/* VRAM Card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-violet-400" />
              GPU 顯存 (VRAM)
            </span>
            {gpu?.power_draw_w != null && (
              <span className="text-xs text-slate-400">{gpu.power_draw_w}W</span>
            )}
          </div>
          <div className="text-2xl font-bold text-slate-100">
            {gpu ? `${(gpu.vram_used_mb / 1024).toFixed(1)} / ${(gpu.vram_total_mb / 1024).toFixed(0)} GB` : "N/A"}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            {gpu ? `已使用 ${gpu.vram_percent}% (${gpu.vram_used_mb} MB)` : "—"}
          </div>
        </div>
        <div className="mt-4">
          <ProgressBar
            percent={gpu?.vram_percent ?? 0}
            barClass={(gpu?.vram_percent ?? 0) > 80 ? "bg-rose-500" : "bg-violet-500"}
          />
        </div>
      </div>

      {/* CPU Card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-sky-400" />
              CPU 使用率
            </span>
            <span className="text-xs text-slate-400">
              {status.cpu.physical_cores}C / {status.cpu.logical_cores}T
            </span>
          </div>
          <div className="text-2xl font-bold text-slate-100">
            {status.cpu.usage_percent.toFixed(1)}%
          </div>
          <div className="text-xs text-slate-400 mt-0.5 truncate">{status.cpu.model}</div>
        </div>
        <div className="mt-3 space-y-2">
          <Sparkline data={cpuHistory} color="#38bdf8" />
          <ProgressBar
            percent={status.cpu.usage_percent}
            barClass={status.cpu.usage_percent > 80 ? "bg-amber-500" : "bg-sky-500"}
          />
        </div>
      </div>

      {/* RAM & Disk Card */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <MemoryStick className="w-4 h-4 text-amber-400" />
              系統記憶體 (RAM)
            </span>
            <span className="text-xs text-slate-400">{status.memory.usage_percent}%</span>
          </div>
          <div className="text-2xl font-bold text-slate-100">
            {status.memory.used_gb} / {status.memory.total_gb} GB
          </div>
          <div className="mt-2">
            <ProgressBar
              percent={status.memory.usage_percent}
              barClass={status.memory.usage_percent > 85 ? "bg-rose-500" : "bg-amber-500"}
            />
          </div>
        </div>
        <div className="mt-4 pt-3 border-t border-slate-800/80 space-y-1.5 text-xs text-slate-400">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" />
              系統/Docker (/)
            </span>
            <span>
              {status.disk.used_gb} / {status.disk.total_gb} GB ({status.disk.usage_percent}%)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate" title={status.workspace_disk.mount_point}>
              工作區資料碟
            </span>
            <span className="text-sky-300 shrink-0">
              剩 {status.workspace_disk.free_gb.toLocaleString()} /{" "}
              {status.workspace_disk.total_gb.toLocaleString()} GB
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
