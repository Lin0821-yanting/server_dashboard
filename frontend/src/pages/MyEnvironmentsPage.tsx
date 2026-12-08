import { useEffect, useState } from "react";
import { Box, HardDrive, KeyRound, RefreshCw, X } from "lucide-react";
import { api } from "../api/client";
import { ContainerCard } from "../components/ContainerCard";
import { useAuth } from "../context/AuthContext";
import type { ContainerItem, StorageSummaryOut } from "../types";

export function MyEnvironmentsPage() {
  const { user } = useAuth();
  const [containers, setContainers] = useState<ContainerItem[]>([]);
  const [storage, setStorage] = useState<StorageSummaryOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logsModal, setLogsModal] = useState<{ name: string; logs: string } | null>(null);
  const [showPwForm, setShowPwForm] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  const load = async (refreshStorage = false) => {
    setLoading(true);
    setError(null);
    try {
      const [data, sSummary] = await Promise.all([
        api.listContainers(false),
        api.getStorageSummary(refreshStorage),
      ]);
      setContainers(data);
      setStorage(sSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法載入環境清單");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAction = async (id: number, action: "start" | "stop" | "restart") => {
    setBusyId(id);
    setError(null);
    try {
      if (action === "start") await api.startContainer(id);
      if (action === "stop") await api.stopContainer(id);
      if (action === "restart") await api.restartContainer(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "容器操作失敗");
    } finally {
      setBusyId(null);
    }
  };

  const handleLogs = async (id: number) => {
    try {
      const res = await api.getContainerLogs(id);
      setLogsModal({ name: res.container_name, logs: res.logs });
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法讀取日誌");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      const res = await api.changePassword(curPw, newPw);
      setPwMsg(res.message);
      setCurPw("");
      setNewPw("");
    } catch (err) {
      setPwMsg(err instanceof Error ? err.message : "密碼變更失敗");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <Box className="w-6 h-6 text-indigo-400" />
            我的可開發環境
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            帳號資源上限：{user?.max_cpu_cores} CPU · {user?.max_ram_gb} GB RAM ·{" "}
            {user?.max_storage_gb} GB 儲存 · {user?.allow_gpu ? "已授權 GPU" : "僅限 CPU"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowPwForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            修改登入密碼
          </button>
          <button
            onClick={() => void load(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重新整理
          </button>
        </div>
      </div>

      {storage && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center gap-1.5 font-medium">
                <HardDrive className="w-4 h-4 text-indigo-400" />
                我的硬碟空間使用量
              </span>
              <span
                className={
                  storage.me.is_over_quota ? "text-rose-400 font-semibold" : "text-slate-300"
                }
              >
                {storage.me.used_gb} / {storage.me.quota_gb} GB（
                {storage.me.is_over_quota ? "已超過個人配額" : `${storage.me.usage_percent}%`}）
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  storage.me.is_over_quota
                    ? "bg-rose-500"
                    : storage.me.usage_percent >= 80
                    ? "bg-amber-500"
                    : "bg-indigo-500"
                }`}
                style={{
                  width: `${Math.min(Math.max(storage.me.usage_percent, 0), 100)}%`,
                }}
              />
            </div>
            <div className="text-[11px] font-mono text-slate-500 truncate">
              目錄：{storage.me.workspace_path}
            </div>
          </div>

          <div className="space-y-1.5 md:border-l md:border-slate-800 md:pl-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium">工作區總硬碟剩餘空間</span>
              <span className="text-sky-300 font-medium">
                剩餘 {storage.workspace_disk.free_gb.toLocaleString()} GB / 共{" "}
                {storage.workspace_disk.total_gb.toLocaleString()} GB
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  storage.workspace_disk.usage_percent >= 85 ? "bg-rose-500" : "bg-sky-500"
                }`}
                style={{
                  width: `${Math.min(
                    Math.max(storage.workspace_disk.usage_percent, 0),
                    100
                  )}%`,
                }}
              />
            </div>
            <div className="text-[11px] text-slate-500">
              請將程式碼與模型權重存於容器內的 <code>/workspace</code>，避免寫入系統空間
            </div>
          </div>
        </div>
      )}

      {showPwForm && (
        <form
          onSubmit={handleChangePassword}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-end gap-3"
        >
          <div>
            <label className="block text-xs text-slate-400 mb-1">目前密碼</label>
            <input
              type="password"
              required
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">新密碼（至少 6 碼）</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white cursor-pointer"
          >
            確認更新
          </button>
          {pwMsg && <span className="text-xs text-indigo-300">{pwMsg}</span>}
        </form>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-slate-400 py-12 text-center">載入開發環境中...</div>
      ) : containers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
          <p className="text-slate-300 font-medium">尚未分配任何開發容器</p>
          <p className="text-sm text-slate-500 mt-1">
            請聯繫實驗室管理員為您的帳號配置 PyTorch / TensorFlow 開發環境與資源配額。
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {containers.map((c) => (
            <ContainerCard
              key={c.id}
              container={c}
              busy={busyId === c.id}
              onStart={(id) => void handleAction(id, "start")}
              onStop={(id) => void handleAction(id, "stop")}
              onRestart={(id) => void handleAction(id, "restart")}
              onViewLogs={(id) => void handleLogs(id)}
            />
          ))}
        </div>
      )}

      {logsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
              <span className="text-sm font-semibold text-slate-100">
                容器日誌：{logsModal.name}
              </span>
              <button
                onClick={() => setLogsModal(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <pre className="p-5 text-xs font-mono text-emerald-300 bg-slate-950 overflow-x-auto max-h-[65vh] whitespace-pre-wrap">
              {logsModal.logs}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
