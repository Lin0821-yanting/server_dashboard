import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  KeyRound,
  Play,
  RotateCw,
  SlidersHorizontal,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import type { ContainerItem } from "../types";
import { copyToClipboard } from "../utils/clipboard";

interface ContainerCardProps {
  container: ContainerItem;
  showOwner?: boolean;
  canDelete?: boolean;
  busy?: boolean;
  onStart: (id: number) => void;
  onStop: (id: number) => void;
  onRestart: (id: number) => void;
  onViewLogs: (id: number) => void;
  onViewStats?: (container: ContainerItem) => void;
  onEdit?: (container: ContainerItem) => void;
  onDelete?: (id: number) => void;
}

const GPU_MODE_LABEL: Record<string, { text: string; cls: string }> = {
  exclusive: {
    text: "GPU 獨佔訓練",
    cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
  shared: {
    text: "GPU 共享掛載",
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  none: {
    text: "僅限 CPU",
    cls: "bg-slate-700/50 text-slate-300 border-slate-600/50",
  },
};

export function ContainerCard({
  container,
  showOwner = false,
  canDelete = false,
  busy = false,
  onStart,
  onStop,
  onRestart,
  onViewLogs,
  onViewStats,
  onEdit,
  onDelete,
}: ContainerCardProps) {
  const [copiedSsh, setCopiedSsh] = useState(false);
  const [copiedPw, setCopiedPw] = useState(false);
  const [copiedReset, setCopiedReset] = useState(false);
  const [showHostKeyHelp, setShowHostKeyHelp] = useState(false);
  const isRunning = container.status === "running";
  const isRestarting = container.status === "restarting";
  const isMissing = container.status === "missing";
  const sshReady = container.connections.ssh_ready ?? isRunning;
  const jupyterReady = container.connections.jupyter_ready ?? isRunning;
  const codeserverReady = container.connections.codeserver_ready ?? isRunning;
  const isStorageOver = container.storage_used_gb > container.storage_quota_gb;
  const gpuBadge = GPU_MODE_LABEL[container.gpu_mode] ?? GPU_MODE_LABEL.none;
  const sshHost = container.connections.ssh_command?.split("@").pop()?.trim() || "";
  const resetKnownHostsCmd =
    sshHost && container.ssh_port ? `ssh-keygen -R "[${sshHost}]:${container.ssh_port}"` : "";

  const copySsh = async () => {
    if (!container.connections.ssh_command) return;
    const ok = await copyToClipboard(container.connections.ssh_command);
    if (ok) {
      setCopiedSsh(true);
      setTimeout(() => setCopiedSsh(false), 1800);
    }
  };

  const copyPw = async () => {
    if (!container.connections.ssh_password) return;
    const ok = await copyToClipboard(container.connections.ssh_password);
    if (ok) {
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 1800);
    }
  };

  const copyResetCmd = async () => {
    if (!resetKnownHostsCmd) return;
    const ok = await copyToClipboard(resetKnownHostsCmd);
    if (ok) {
      setCopiedReset(true);
      setTimeout(() => setCopiedReset(false), 1800);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isRunning ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-slate-500"
              }`}
            />
            <h3 className="text-base font-semibold text-slate-100">{container.name}</h3>
            <span className="text-xs font-mono text-slate-500">#{container.container_id}</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            映像檔：{container.image_name}
            {showOwner && (
              <span className="ml-3 text-indigo-300">
                擁有者：{container.owner_display_name} (@{container.owner_username})
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${gpuBadge.cls}`}>
            {gpuBadge.text}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-medium border ${
              isRunning
                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                : isRestarting
                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                : isMissing
                ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                : "bg-slate-800 text-slate-400 border-slate-700"
            }`}
          >
            {isRunning
              ? "運行中"
              : isRestarting
              ? "重啟中"
              : isMissing
              ? "宿主機已遺失"
              : "已停止"}
          </span>
        </div>
      </div>

      {/* Resource Spec Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2">
          <div className="text-slate-500">CPU 配額</div>
          <div className="font-semibold text-slate-200 mt-0.5">{container.cpu_limit} Cores</div>
        </div>
        <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2">
          <div className="text-slate-500">記憶體上限</div>
          <div className="font-semibold text-slate-200 mt-0.5">{container.ram_limit_gb} GB</div>
        </div>
        <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2">
          <div className="text-slate-500">Shared Memory</div>
          <div className="font-semibold text-slate-200 mt-0.5">{container.shm_size_gb} GB</div>
        </div>
        <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2">
          <div className="text-slate-500">磁碟用量 / 配額</div>
          <div className="font-semibold text-slate-200 mt-0.5">
            <span className={isStorageOver ? "text-rose-400" : ""}>
              {container.storage_used_gb}
            </span>{" "}
            / {container.storage_quota_gb} GB {container.mount_datasets ? "+ 資料集(RO)" : ""}
          </div>
        </div>
      </div>

      {(container.gpu_idle_warning || isStorageOver) && (
        <div className="space-y-1.5">
          {container.gpu_idle_warning && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {!showOwner ? "你的容器目前 " : `${container.owner_display_name} (@${container.owner_username}) `}
                GPU 獨佔已閒置 {container.gpu_idle_minutes ?? 0} 分鐘
                {(container.gpu_auto_stop_minutes ?? 0) > 0
                  ? `（連續閒置達 ${container.gpu_auto_stop_minutes} 分鐘將自動停止以釋放 GPU）`
                  : ""}
              </span>
            </div>
          )}
          {isStorageOver && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>
                {!showOwner
                  ? "你的工作區用量已超過容器儲存配額，重新啟動或新建容器將受限，請清理後再試。"
                  : `@${container.owner_username} 工作區用量已超過容器儲存配額，重新啟動或新建容器將受限。`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Connection Entrypoints */}
      <div className="rounded-lg bg-slate-950/70 border border-slate-800/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-400">
          <span>可開發環境連線入口</span>
          {isRunning && !(container.connections.services_ready ?? true) && (
            <span className="text-[11px] text-amber-300">部分服務初始化中（自動偵測）</span>
          )}
        </div>
        {container.connections.ssh_command && (
          <div className="flex items-center justify-between gap-2 bg-slate-900 rounded-md px-3 py-2 border border-slate-800">
            <div className="flex items-center gap-2 min-w-0">
              <Terminal className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              {!isRunning || sshReady ? (
                <code translate="no" className="text-xs text-sky-300 truncate">
                  {container.connections.ssh_command}
                </code>
              ) : (
                <span className="text-xs text-amber-300 truncate">
                  SSH 服務 (:{container.ssh_port}) 正在啟動監聽中，請稍候...
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isRunning && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded border ${
                    sshReady
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {sshReady ? "就緒" : "啟動中"}
                </span>
              )}
              <button
                type="button"
                translate="no"
                disabled={isRunning && !sshReady}
                onClick={() => void copySsh()}
                className="shrink-0 flex items-center gap-1 text-xs text-slate-300 hover:text-slate-100 disabled:opacity-40 px-2 py-1 rounded bg-slate-800 cursor-pointer"
              >
                <span className="inline-flex items-center">
                  {copiedSsh ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </span>
                <span>{copiedSsh ? "已複製" : "複製"}</span>
              </button>
            </div>
          </div>
        )}

        {container.connections.ssh_command && resetKnownHostsCmd && (
          <div className="space-y-1.5">
            <button
              type="button"
              translate="no"
              onClick={() => setShowHostKeyHelp((v) => !v)}
              className="text-[11px] text-slate-400 hover:text-sky-300 underline decoration-dotted underline-offset-2 cursor-pointer"
            >
              <span>
                {showHostKeyHelp
                  ? "收合 Host key 衝突解決指令"
                  : "SSH 出現 Host key changed / verification failed？"}
              </span>
            </button>
            {showHostKeyHelp && (
              <div className="rounded-md border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 space-y-1.5">
                <div>
                  若您的電腦曾連過相同埠號的舊容器，請先在本機執行以下指令清除舊金鑰再重連：
                </div>
                <div className="flex items-center justify-between gap-2 rounded bg-slate-900/90 px-2.5 py-1.5 border border-slate-800">
                  <code translate="no" className="font-mono text-sky-300 truncate">
                    {resetKnownHostsCmd}
                  </code>
                  <button
                    type="button"
                    translate="no"
                    onClick={() => void copyResetCmd()}
                    className="shrink-0 flex items-center gap-1 text-xs text-slate-300 hover:text-slate-100 px-2 py-0.5 rounded bg-slate-800 cursor-pointer"
                  >
                    <span className="inline-flex items-center">
                      {copiedReset ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </span>
                    <span>{copiedReset ? "已複製" : "複製"}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {container.connections.ssh_password && (
          <div className="flex items-center justify-between gap-2 bg-slate-900 rounded-md px-3 py-1.5 border border-slate-800 text-xs">
            <div className="flex items-center gap-2 min-w-0 text-slate-300">
              <KeyRound className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="text-slate-400">SSH / Web VS Code 密碼：</span>
              <code translate="no" className="font-mono text-amber-300">
                {container.connections.ssh_password}
              </code>
            </div>
            <button
              type="button"
              translate="no"
              onClick={() => void copyPw()}
              className="shrink-0 flex items-center gap-1 text-xs text-slate-300 hover:text-slate-100 px-2 py-1 rounded bg-slate-800 cursor-pointer"
            >
              <span className="inline-flex items-center">
                {copiedPw ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </span>
              <span>{copiedPw ? "已複製" : "複製"}</span>
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {container.connections.jupyter_url &&
            (container.mode === "simulation" ? (
              <Link
                to={isRunning ? `/sim/env/${container.id}?tool=jupyter` : "#"}
                onClick={(e) => {
                  if (!isRunning) e.preventDefault();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  isRunning
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25"
                    : "bg-slate-800/50 text-slate-500 border-slate-800 pointer-events-none"
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                JupyterLab 模擬預覽 (:{container.jupyter_port})
              </Link>
            ) : (
              <a
                href={isRunning && jupyterReady ? container.connections.jupyter_url : undefined}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  if (!isRunning || !jupyterReady) e.preventDefault();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  isRunning && jupyterReady
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25"
                    : "bg-slate-800/50 text-slate-500 border-slate-800 pointer-events-none"
                }`}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {isRunning && !jupyterReady
                  ? `JupyterLab 啟動中 (:${container.jupyter_port})`
                  : `JupyterLab (:${container.jupyter_port})`}
              </a>
            ))}
          {container.connections.codeserver_url &&
            (container.mode === "simulation" ? (
              <Link
                to={isRunning ? `/sim/env/${container.id}?tool=codeserver` : "#"}
                onClick={(e) => {
                  if (!isRunning) e.preventDefault();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  isRunning
                    ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30 hover:bg-indigo-500/25"
                    : "bg-slate-800/50 text-slate-500 border-slate-800 pointer-events-none"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                Web VS Code 模擬預覽 (:{container.codeserver_port})
              </Link>
            ) : (
              <a
                href={isRunning && codeserverReady ? container.connections.codeserver_url : undefined}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  if (!isRunning || !codeserverReady) e.preventDefault();
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  isRunning && codeserverReady
                    ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30 hover:bg-indigo-500/25"
                    : "bg-slate-800/50 text-slate-500 border-slate-800 pointer-events-none"
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                {isRunning && !codeserverReady
                  ? `Web VS Code 初始化中 (:${container.codeserver_port})`
                  : `Web VS Code (:${container.codeserver_port})`}
              </a>
            ))}
          {container.connections.tensorboard_url && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs text-slate-400 bg-slate-900 border border-slate-800">
              TensorBoard Port :{container.extra_port}
            </span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          {!isRunning ? (
            <button
              disabled={busy || isMissing}
              onClick={() => onStart(container.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              啟動容器
            </button>
          ) : (
            <button
              disabled={busy}
              onClick={() => onStop(container.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600/80 hover:bg-amber-600 disabled:opacity-50 text-white cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              停止容器
            </button>
          )}
          <button
            disabled={busy || isMissing}
            onClick={() => onRestart(container.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            重啟
          </button>
          <button
            onClick={() => onViewLogs(container.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            即時日誌
          </button>
          {onViewStats && (
            <button
              onClick={() => onViewStats(container)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-600/15 hover:bg-sky-600/30 text-sky-300 border border-sky-500/30 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5" />
              即時資源
            </button>
          )}
          {onEdit && (
            <button
              disabled={busy}
              onClick={() => onEdit(container)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 border border-indigo-500/30 disabled:opacity-50 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              調整資源
            </button>
          )}
        </div>

        {canDelete && onDelete && (
          <button
            disabled={busy}
            onClick={() => onDelete(container.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-500/30 disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            移除容器
          </button>
        )}
      </div>
    </div>
  );
}
