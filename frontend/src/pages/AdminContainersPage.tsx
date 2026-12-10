import { useEffect, useState } from "react";
import { Cpu, Plus, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import { ContainerCard } from "../components/ContainerCard";
import { ContainerLogsModal } from "../components/ContainerLogsModal";
import { ContainerStatsModal } from "../components/ContainerStatsModal";
import { CreateContainerModal } from "../components/CreateContainerModal";
import { EditContainerModal } from "../components/EditContainerModal";
import { WorkspaceDiskBanner } from "../components/WorkspaceDiskBanner";
import type {
  ContainerItem,
  ImageTemplate,
  StorageSummaryOut,
  UserSummary,
} from "../types";

export function AdminContainersPage() {
  const [containers, setContainers] = useState<ContainerItem[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [images, setImages] = useState<ImageTemplate[]>([]);
  const [storage, setStorage] = useState<StorageSummaryOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [editingContainer, setEditingContainer] = useState<ContainerItem | null>(null);
  const [logsContainer, setLogsContainer] = useState<ContainerItem | null>(null);
  const [statsContainer, setStatsContainer] = useState<ContainerItem | null>(null);

  const loadAll = async (refreshStorage = false) => {
    setLoading(true);
    setError(null);
    try {
      const [cList, uList, iList, sSummary] = await Promise.all([
        api.listContainers(true),
        api.listUsers(),
        api.listImages(),
        api.getStorageSummary(refreshStorage),
      ]);
      setContainers(cList);
      setUsers(uList);
      setImages(iList);
      setStorage(sSummary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法載入容器管理資料");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    const hasPending = containers.some(
      (c) => c.status === "restarting" || (c.status === "running" && c.connections.services_ready === false)
    );
    if (!hasPending) return;
    const timer = window.setInterval(() => {
      void api
        .listContainers(true)
        .then((cList) => setContainers(cList))
        .catch(() => {});
    }, 4000);
    return () => window.clearInterval(timer);
  }, [containers]);

  const handleAction = async (id: number, action: "start" | "stop" | "restart" | "delete") => {
    if (action === "delete" && !window.confirm("確定要永久移除此容器嗎？(個人目錄資料仍會保留於宿主機)")) {
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      if (action === "start") await api.startContainer(id);
      if (action === "stop") await api.stopContainer(id);
      if (action === "restart") await api.restartContainer(id);
      if (action === "delete") await api.deleteContainer(id);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "容器操作失敗");
    } finally {
      setBusyId(null);
    }
  };

  const handleLogs = (item: ContainerItem) => {
    setLogsContainer(item);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <Cpu className="w-6 h-6 text-indigo-400" />
            全域容器與資源分配
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            為同學配發隔離的 Docker 容器，設定 CPU、RAM、SHM、磁碟掛載與 RTX 4500 GPU 權限
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void loadAll(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重新整理
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            分配新容器
          </button>
        </div>
      </div>

      {storage && <WorkspaceDiskBanner disk={storage.workspace_disk} />}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="text-slate-400 py-12 text-center">載入所有容器中...</div>
      ) : containers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
          <p className="text-slate-300 font-medium">目前尚未建立任何開發容器</p>
          <p className="text-sm text-slate-500 mt-1">點擊右上角「分配新容器」開始為同學配發環境。</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {containers.map((c) => (
            <ContainerCard
              key={c.id}
              container={c}
              showOwner
              canDelete
              busy={busyId === c.id}
              onStart={(id) => void handleAction(id, "start")}
              onStop={(id) => void handleAction(id, "stop")}
              onRestart={(id) => void handleAction(id, "restart")}
              onViewLogs={() => handleLogs(c)}
              onViewStats={(item) => setStatsContainer(item)}
              onEdit={(item) => setEditingContainer(item)}
              onDelete={(id) => void handleAction(id, "delete")}
            />
          ))}
        </div>
      )}

      {showCreate && (
        <CreateContainerModal
          users={users}
          images={images}
          onClose={() => setShowCreate(false)}
          onSubmit={async (payload) => {
            await api.createContainer(payload);
            await loadAll();
          }}
        />
      )}

      {editingContainer && (
        <EditContainerModal
          container={editingContainer}
          owner={users.find((u) => u.id === editingContainer.user_id)}
          onClose={() => setEditingContainer(null)}
          onSubmit={async (payload) => {
            await api.updateContainer(editingContainer.id, payload);
            await loadAll();
          }}
        />
      )}

      {logsContainer && (
        <ContainerLogsModal
          container={logsContainer}
          onClose={() => setLogsContainer(null)}
        />
      )}

      {statsContainer && (
        <ContainerStatsModal
          container={statsContainer}
          onClose={() => setStatsContainer(null)}
        />
      )}
    </div>
  );
}
