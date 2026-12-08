import React, { useEffect, useState } from "react";
import { Plus, Trash2, Users } from "lucide-react";
import { api } from "../api/client";
import { WorkspaceDiskBanner } from "../components/WorkspaceDiskBanner";
import type { StorageSummaryOut, UserSummary } from "../types";

export function AdminUsersPage() {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [storage, setStorage] = useState<StorageSummaryOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"user" | "admin">("user");
  const [maxCpu, setMaxCpu] = useState(8);
  const [maxRam, setMaxRam] = useState(32);
  const [maxStorage, setMaxStorage] = useState(100);
  const [allowGpu, setAllowGpu] = useState(true);

  const load = async (refreshStorage = false) => {
    if (refreshStorage) {
      setScanning(true);
    } else {
      setLoading(true);
    }
    try {
      const [uList, sSummary] = await Promise.all([
        api.listUsers(),
        api.getStorageSummary(refreshStorage),
      ]);
      setUsers(uList);
      setStorage(sSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法載入使用者清單");
    } finally {
      setLoading(false);
      setScanning(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.createUser({
        username,
        display_name: displayName,
        email,
        password,
        role,
        max_cpu_cores: maxCpu,
        max_ram_gb: maxRam,
        max_storage_gb: maxStorage,
        allow_gpu: allowGpu,
      });
      setShowCreate(false);
      setUsername("");
      setDisplayName("");
      setEmail("");
      setPassword("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "建立使用者失敗");
    }
  };

  const toggleActive = async (u: UserSummary) => {
    setError(null);
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "更新狀態失敗");
    }
  };

  const handleDelete = async (u: UserSummary) => {
    if (!window.confirm(`確定要刪除使用者 @${u.username} 嗎？`)) return;
    setError(null);
    try {
      await api.deleteUser(u.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除使用者失敗");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <Users className="w-6 h-6 text-indigo-400" />
            使用者與資源配額管理
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            建立實驗室同學帳號並設定可用的 CPU、RAM、磁碟與 GPU 權限上限
          </p>
        </div>

        <button
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          新增使用者
        </button>
      </div>

      {storage && (
        <WorkspaceDiskBanner
          disk={storage.workspace_disk}
          refreshing={scanning}
          onRefresh={() => void load(true)}
        />
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-200">建立新成員帳號</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">帳號 (英數/_/-)</label>
              <input
                type="text"
                required
                pattern="^[a-zA-Z0-9_-]+$"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">顯示名稱</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">初始密碼（至少 6 碼）</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">角色權限</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "user" | "admin")}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              >
                <option value="user">一般使用者（同學）</option>
                <option value="admin">管理者</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">CPU 上限 (Cores)</label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="20"
                value={maxCpu}
                onChange={(e) => setMaxCpu(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">RAM 上限 (GB)</label>
              <input
                type="number"
                min="1"
                max="256"
                value={maxRam}
                onChange={(e) => setMaxRam(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">儲存空間上限 (GB)</label>
              <input
                type="number"
                min="10"
                max="5000"
                value={maxStorage}
                onChange={(e) => setMaxStorage(Number(e.target.value))}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowGpu}
                  onChange={(e) => setAllowGpu(e.target.checked)}
                />
                授權使用 RTX 4500 GPU
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
            >
              確認建立
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 bg-slate-950/50">
            <tr>
              <th className="px-4 py-3">使用者</th>
              <th className="px-4 py-3">角色</th>
              <th className="px-4 py-3">CPU / RAM 上限</th>
              <th className="px-4 py-3">工作區磁碟用量 / 配額</th>
              <th className="px-4 py-3">GPU 權限</th>
              <th className="px-4 py-3">狀態</th>
              <th className="px-4 py-3 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  載入中...
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const storageItem = storage?.users.find((item) => item.user_id === u.id);
                const usedGb = storageItem?.used_gb ?? u.storage_used_gb ?? 0;
                const quotaGb = Math.max(u.max_storage_gb, 1);
                const pct = storageItem?.usage_percent ?? Math.round((usedGb / quotaGb) * 1000) / 10;
                const over = usedGb > u.max_storage_gb;

                return (
                  <tr key={u.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{u.display_name}</div>
                      <div className="text-xs text-slate-400">@{u.username}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs border ${
                          u.role === "admin"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : "bg-sky-500/15 text-sky-300 border-sky-500/30"
                        }`}
                      >
                        {u.role === "admin" ? "管理者" : "使用者"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {u.max_cpu_cores} Cores · {u.max_ram_gb} GB
                    </td>
                    <td className="px-4 py-3 min-w-[190px]">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className={over ? "text-rose-400 font-semibold" : "text-slate-200"}>
                          {usedGb} / {u.max_storage_gb} GB
                        </span>
                        <span className={over ? "text-rose-400" : "text-slate-400"}>
                          {over ? "已超標" : `${pct}%`}
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            over ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-sky-500"
                          }`}
                          style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {u.allow_gpu ? (
                        <span className="text-emerald-400 text-xs font-medium">允許使用 GPU</span>
                      ) : (
                        <span className="text-slate-500 text-xs">僅限 CPU</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => void toggleActive(u)}
                        className={`px-2.5 py-0.5 rounded-full text-xs font-medium border cursor-pointer ${
                          u.is_active
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                        }`}
                      >
                        {u.is_active ? "啟用中" : "已停用"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => void handleDelete(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        刪除
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
