import React, { useState } from "react";
import { X } from "lucide-react";
import type { ContainerItem, GpuMode, UserSummary } from "../types";

interface EditContainerModalProps {
  container: ContainerItem;
  owner?: UserSummary;
  onClose: () => void;
  onSubmit: (payload: {
    cpu_limit: number;
    ram_limit_gb: number;
    storage_quota_gb: number;
    gpu_mode: GpuMode;
    notes: string;
  }) => Promise<void>;
}

export function EditContainerModal({
  container,
  owner,
  onClose,
  onSubmit,
}: EditContainerModalProps) {
  const [cpuLimit, setCpuLimit] = useState<number>(container.cpu_limit);
  const [ramLimitGb, setRamLimitGb] = useState<number>(container.ram_limit_gb);
  const [storageQuotaGb, setStorageQuotaGb] = useState<number>(container.storage_quota_gb);
  const [gpuMode, setGpuMode] = useState<GpuMode>(container.gpu_mode);
  const [notes, setNotes] = useState<string>(container.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxCpu = owner?.max_cpu_cores ?? 20;
  const maxRam = owner?.max_ram_gb ?? 256;
  const maxStorage = owner?.max_storage_gb ?? 5000;
  const gpuHardwareLockedNone = container.mode === "real" && container.gpu_mode === "none";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        cpu_limit: cpuLimit,
        ram_limit_gb: ramLimitGb,
        storage_quota_gb: storageQuotaGb,
        gpu_mode: gpuMode,
        notes,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "調整容器資源失敗");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">調整容器資源配額</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {container.name} — {container.owner_display_name} (@{container.owner_username})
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

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-sm text-rose-300">
              {error}
            </div>
          )}

          {owner && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300">
              使用者帳號上限：{owner.max_cpu_cores} CPU · {owner.max_ram_gb} GB RAM ·{" "}
              {owner.max_storage_gb} GB 儲存 · {owner.allow_gpu ? "允許 GPU" : "僅限 CPU"}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                CPU 核心數
              </label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={maxCpu}
                required
                value={cpuLimit}
                onChange={(e) => setCpuLimit(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                記憶體上限 (GB)
              </label>
              <input
                type="number"
                min={1}
                max={maxRam}
                required
                value={ramLimitGb}
                onChange={(e) => setRamLimitGb(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                儲存配額 (GB)
              </label>
              <input
                type="number"
                min={5}
                max={maxStorage}
                required
                value={storageQuotaGb}
                onChange={(e) => setStorageQuotaGb(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              RTX 4500 GPU 模式
            </label>
            <select
              value={gpuMode}
              disabled={gpuHardwareLockedNone}
              onChange={(e) => setGpuMode(e.target.value as GpuMode)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
            >
              {gpuHardwareLockedNone ? (
                <option value="none">僅限 CPU（建立時未掛載 GPU）</option>
              ) : (
                <>
                  <option value="shared" disabled={owner && !owner.allow_gpu}>
                    GPU 共享掛載（允許多人同時推論/測試）
                  </option>
                  <option value="exclusive" disabled={owner && !owner.allow_gpu}>
                    GPU 獨佔訓練（鎖定全卡）
                  </option>
                  {container.mode !== "real" && <option value="none">僅限 CPU</option>}
                </>
              )}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              CPU 與記憶體上限會透過 Docker 即時套用（無須重建容器）；若需更換「有/無 GPU 掛載」或 Shared Memory，請刪除容器後重新建立。
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">備註說明</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="例如：擴增 CPU 核心以加速前處理"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
            >
              {submitting ? "套用中..." : "儲存調整"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
