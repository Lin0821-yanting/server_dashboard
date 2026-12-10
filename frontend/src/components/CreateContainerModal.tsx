import React, { useState } from "react";
import { X } from "lucide-react";
import type { GpuMode, ImageTemplate, UserSummary } from "../types";

interface CreateContainerModalProps {
  users: UserSummary[];
  images: ImageTemplate[];
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    user_id: number;
    image_id: number;
    cpu_limit: number;
    ram_limit_gb: number;
    shm_size_gb: number;
    storage_quota_gb: number;
    gpu_mode: GpuMode;
    mount_datasets: boolean;
    notes: string;
  }) => Promise<void>;
}

export function CreateContainerModal({
  users,
  images,
  onClose,
  onSubmit,
}: CreateContainerModalProps) {
  const activeUsers = users.filter((u) => u.is_active);
  const defaultUser = activeUsers[0];
  const defaultImage = images[0];

  const [userId, setUserId] = useState<number>(defaultUser?.id ?? 0);
  const [imageId, setImageId] = useState<number>(defaultImage?.id ?? 0);
  const [name, setName] = useState<string>(
    defaultUser ? `${defaultUser.username}-pytorch-01` : "lab-dev-01"
  );
  const [cpuLimit, setCpuLimit] = useState<number>(4);
  const [ramLimitGb, setRamLimitGb] = useState<number>(16);
  const [shmSizeGb, setShmSizeGb] = useState<number>(8);
  const [storageQuotaGb, setStorageQuotaGb] = useState<number>(50);
  const [gpuMode, setGpuMode] = useState<GpuMode>("shared");
  const [mountDatasets, setMountDatasets] = useState<boolean>(true);
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedUser = activeUsers.find((u) => u.id === userId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        name,
        user_id: userId,
        image_id: imageId,
        cpu_limit: cpuLimit,
        ram_limit_gb: ramLimitGb,
        shm_size_gb: shmSizeGb,
        storage_quota_gb: storageQuotaGb,
        gpu_mode: gpuMode,
        mount_datasets: mountDatasets,
        notes,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "建立容器失敗");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-slate-100">分配開發容器與硬體資源</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-sm text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                指派使用者
              </label>
              <select
                value={userId}
                onChange={(e) => {
                  const uid = Number(e.target.value);
                  setUserId(uid);
                  const target = activeUsers.find((u) => u.id === uid);
                  if (target) {
                    setName(`${target.username}-dev-01`);
                    if (!target.allow_gpu) setGpuMode("none");
                  }
                }}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              >
                {activeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.display_name} (@{u.username})
                  </option>
                ))}
              </select>
              {selectedUser && (
                <p className="text-[11px] text-slate-500 mt-1">
                  配額已分配／上限：{selectedUser.allocated_cpu_cores ?? 0}/{selectedUser.max_cpu_cores} CPU ·{" "}
                  {selectedUser.allocated_ram_gb ?? 0}/{selectedUser.max_ram_gb} GB RAM ·{" "}
                  {selectedUser.allocated_storage_gb ?? 0}/{selectedUser.max_storage_gb} GB 儲存 ·{" "}
                  {selectedUser.allow_gpu ? "可使用 GPU" : "僅限 CPU"}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                容器名稱（僅限英數與 - _）
              </label>
              <input
                type="text"
                required
                pattern="^[a-zA-Z0-9_-]+$"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              開發環境映像檔模板
            </label>
            <select
              value={imageId}
              onChange={(e) => setImageId(Number(e.target.value))}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
            >
              {images.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.name} ({img.docker_image})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">CPU Cores</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max={selectedUser?.max_cpu_cores ?? 20}
                value={cpuLimit}
                onChange={(e) => setCpuLimit(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">RAM (GB)</label>
              <input
                type="number"
                min="1"
                max={selectedUser?.max_ram_gb ?? 64}
                value={ramLimitGb}
                onChange={(e) => setRamLimitGb(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">SHM (GB)</label>
              <input
                type="number"
                min="1"
                max="64"
                value={shmSizeGb}
                onChange={(e) => setShmSizeGb(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">儲存配額 (GB)</label>
              <input
                type="number"
                min="5"
                max={selectedUser?.max_storage_gb ?? 1000}
                value={storageQuotaGb}
                onChange={(e) => setStorageQuotaGb(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              RTX 4500 GPU 分配模式
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { val: "shared", title: "共享掛載", desc: "可與其他輕量開發共存" },
                { val: "exclusive", title: "獨佔訓練", desc: "鎖定整張 GPU 防止搶卡" },
                { val: "none", title: "不分配 GPU", desc: "僅供 CPU 測試或前處理" },
              ].map((opt) => {
                const disabled = opt.val !== "none" && selectedUser && !selectedUser.allow_gpu;
                return (
                  <button
                    key={opt.val}
                    type="button"
                    disabled={Boolean(disabled)}
                    onClick={() => setGpuMode(opt.val as GpuMode)}
                    className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer disabled:opacity-40 ${
                      gpuMode === opt.val
                        ? "border-indigo-500 bg-indigo-500/15 text-indigo-200"
                        : "border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-600"
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={mountDatasets}
              onChange={(e) => setMountDatasets(e.target.checked)}
              className="rounded border-slate-600 bg-slate-950"
            />
            唯讀掛載實驗室共用資料集 (`/datasets`)
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">備註</label>
            <input
              type="text"
              placeholder="例如：影像辨識實驗用容器"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
            >
              {submitting ? "建立中..." : "建立並啟動容器"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
