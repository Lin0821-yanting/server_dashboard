import { HardDrive, RefreshCw } from "lucide-react";
import type { DiskStatus } from "../types";

interface WorkspaceDiskBannerProps {
  disk: DiskStatus;
  onRefresh?: () => void;
  refreshing?: boolean;
}

export function WorkspaceDiskBanner({
  disk,
  onRefresh,
  refreshing = false,
}: WorkspaceDiskBannerProps) {
  const highUsage = disk.usage_percent >= 85;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="space-y-1 flex-1 min-w-0">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
          <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
          <span>工作區資料碟容量（掛載路徑：{disk.mount_point}）</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-lg font-bold text-slate-100">
            剩餘 {disk.free_gb.toLocaleString()} GB
          </span>
          <span className="text-xs text-slate-400">
            已用 {disk.used_gb.toLocaleString()} / {disk.total_gb.toLocaleString()} GB（
            {disk.usage_percent}%）
          </span>
        </div>
        <div className="w-full max-w-md h-2 rounded-full bg-slate-800 overflow-hidden mt-1.5">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              highUsage ? "bg-rose-500" : "bg-sky-500"
            }`}
            style={{ width: `${Math.min(Math.max(disk.usage_percent, 0), 100)}%` }}
          />
        </div>
      </div>

      {onRefresh && (
        <button
          type="button"
          disabled={refreshing}
          onClick={onRefresh}
          className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {refreshing ? "掃描中..." : "重新掃描用量"}
        </button>
      )}
    </div>
  );
}
