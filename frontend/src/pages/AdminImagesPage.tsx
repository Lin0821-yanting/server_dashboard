import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderSync,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { ImageHostSummary, ImageTemplate } from "../types";

type CategoryTab = "dev" | "in_use" | "pending" | "infra" | "all";
type ViewMode = "grid" | "list";

export function AdminImagesPage() {
  const [images, setImages] = useState<ImageTemplate[]>([]);
  const [hostSummary, setHostSummary] = useState<ImageHostSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  // Catalog view, filter, search & pagination
  const [category, setCategory] = useState<CategoryTab>("dev");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageSize, setPageSize] = useState<number>(6);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<ImageTemplate | null>(null);
  const [removeFromHost, setRemoveFromHost] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Create form
  const [name, setName] = useState("");
  const [dockerImage, setDockerImage] = useState("");
  const [description, setDescription] = useState("");
  const [hasSsh, setHasSsh] = useState(true);
  const [hasJupyter, setHasJupyter] = useState(true);
  const [hasCodeserver, setHasCodeserver] = useState(true);

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const [imgList, summary] = await Promise.all([
        api.listImages(),
        api.getImageHostSummary(),
      ]);
      setImages(Array.isArray(imgList) ? imgList : []);
      setHostSummary(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法載入映像檔列表");
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hasPulling = images.some((img) => img.pull_status === "pulling");
  useEffect(() => {
    if (!hasPulling) return;
    const timer = window.setInterval(() => {
      void load(false);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hasPulling, load]);

  const counts = useMemo(() => {
    return {
      dev: images.filter((i) => !i.is_infra).length,
      in_use: images.filter((i) => i.used_by_containers.length > 0).length,
      pending: images.filter((i) => !i.is_pulled).length,
      infra: images.filter((i) => i.is_infra).length,
      all: images.length,
    };
  }, [images]);

  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return images.filter((img) => {
      if (category === "dev" && img.is_infra) return false;
      if (category === "in_use" && img.used_by_containers.length === 0) return false;
      if (category === "pending" && img.is_pulled) return false;
      if (category === "infra" && !img.is_infra) return false;

      if (!q) return true;
      return (
        img.name.toLowerCase().includes(q) ||
        img.docker_image.toLowerCase().includes(q) ||
        img.used_by_containers.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [images, category, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredImages.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedImages = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredImages.slice(start, start + pageSize);
  }, [filteredImages, safePage, pageSize]);

  useEffect(() => {
    setCurrentPage(1);
  }, [category, searchQuery, pageSize]);

  const handleSync = async () => {
    setError(null);
    setNotice(null);
    setSyncing(true);
    try {
      const res = await api.syncImages(true);
      setImages(res.images);
      const summary = await api.getImageHostSummary();
      setHostSummary(summary);
      setNotice(`已完成伺服器映像檔同步：新增 ${res.added} 個、更新 ${res.updated} 個映像檔。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "同步工作站映像檔失敗");
    } finally {
      setSyncing(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.createImage({
        name,
        docker_image: dockerImage,
        description,
        has_ssh: hasSsh,
        has_jupyter: hasJupyter,
        has_codeserver: hasCodeserver,
      });
      setShowAdd(false);
      setName("");
      setDockerImage("");
      setDescription("");
      await load(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "新增映像檔失敗");
    }
  };

  const handlePull = async (id: number) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await api.pullImage(id);
      if (updated.pull_status === "pulling") {
        setNotice(`已開始於背景拉取「${updated.docker_image}」，頁面每 2 秒會自動更新下載進度。`);
      } else if (updated.pull_status === "ready") {
        setNotice(`映像檔「${updated.docker_image}」已就緒。`);
      }
      await load(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "拉取映像檔失敗");
    }
  };

  const openDeleteModal = (img: ImageTemplate) => {
    setDeleteError(null);
    setRemoveFromHost(false);
    setDeleteTarget(img);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    setNotice(null);
    setDeleting(true);
    try {
      await api.deleteImage(deleteTarget.id, removeFromHost);
      setNotice(
        removeFromHost
          ? `已移除模板「${deleteTarget.name}」並從伺服器刪除映像檔。`
          : `已從平台移除模板「${deleteTarget.name}」（伺服器硬碟檔案仍保留）。`
      );
      setDeleteTarget(null);
      setRemoveFromHost(false);
      await load(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "刪除映像檔失敗");
    } finally {
      setDeleting(false);
    }
  };

  const renderStatusBadge = (img: ImageTemplate) => {
    const isPulling = img.pull_status === "pulling";
    const isError = img.pull_status === "error";
    const isReady = img.is_pulled && !isPulling;

    if (isPulling) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border bg-indigo-500/15 text-indigo-300 border-indigo-500/30">
          <Loader2 className="w-3 h-3 animate-spin" />
          拉取中
        </span>
      );
    }
    if (isReady) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
          已就緒
        </span>
      );
    }
    if (isError) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs border bg-rose-500/15 text-rose-300 border-rose-500/30">
          拉取失敗
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-xs border bg-amber-500/15 text-amber-300 border-amber-500/30">
        待拉取
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <HardDrive className="w-6 h-6 text-indigo-400" />
            映像檔模板管理
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            管理實驗室開發映像檔，支援同步伺服器現有環境並查看容器使用狀態
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void load(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "更新中..." : "重新整理"}
          </button>
          <button
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            新增映像檔模板
          </button>
        </div>
      </div>

      {/* Simplified 3-metric Summary + One-click Sync */}
      {hostSummary && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1 min-w-[260px]">
            <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3.5 py-2.5">
              <div className="text-xs text-slate-400">伺服器本機映像檔</div>
              <div className="text-lg font-bold text-sky-300 mt-0.5">
                {hostSummary.host_image_count} 個
                {hostSummary.host_total_size_gb > 0 && (
                  <span className="text-xs font-normal text-slate-400 ml-1.5">
                    ({hostSummary.host_total_size_gb} GB)
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3.5 py-2.5">
              <div className="text-xs text-slate-400">UI 已就緒 / 納管數量</div>
              <div className="text-lg font-bold text-emerald-300 mt-0.5">
                {hostSummary.ready_count} / {hostSummary.managed_count} 個
              </div>
            </div>

            <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3.5 py-2.5">
              <div className="text-xs text-slate-400">容器正在使用中</div>
              <div className="text-lg font-bold text-amber-300 mt-0.5">
                {hostSummary.in_use_count} 個
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSync()}
            title="掃描伺服器現有 Docker Image 並更新至下方清單"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-sky-600/20 text-sky-300 border border-sky-500/30 hover:bg-sky-600/30 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {syncing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FolderSync className="w-4 h-4" />
            )}
            {syncing ? "同步掃描中..." : "同步伺服器映像檔"}
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/15 px-4 py-3 text-sm text-indigo-200">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Add template form */}
      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-slate-800 bg-slate-900/80 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">模板顯示名稱</label>
              <input
                type="text"
                required
                placeholder="例如：PyTorch 2.5 + vLLM"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Docker Image Tag</label>
              <input
                type="text"
                required
                placeholder="例如：pytorch/pytorch:2.5.1-cuda12.4-cudnn9-devel"
                value={dockerImage}
                onChange={(e) => setDockerImage(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">環境說明</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-5 text-sm text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={hasSsh} onChange={(e) => setHasSsh(e.target.checked)} />
              支援 SSH (Port 22)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasJupyter}
                onChange={(e) => setHasJupyter(e.target.checked)}
              />
              支援 JupyterLab (Port 8888)
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasCodeserver}
                onChange={(e) => setHasCodeserver(e.target.checked)}
              />
              支援 Web VS Code (Port 8080)
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
            >
              儲存模板
            </button>
          </div>
        </form>
      )}

      {/* E-commerce Catalog Toolbar: Category Tabs, Search, PageSize, View Switcher */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "dev", label: "開發環境", count: counts.dev },
                { id: "in_use", label: "使用中", count: counts.in_use },
                { id: "pending", label: "待拉取", count: counts.pending },
                { id: "infra", label: "系統服務", count: counts.infra },
                { id: "all", label: "全部", count: counts.all },
              ] as { id: CategoryTab; label: string; count: number }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  category === tab.id
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="搜尋名稱、Tag 或容器..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 pl-8 pr-3 py-1.5 text-xs text-slate-100 w-52 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
              aria-label="每頁顯示筆數"
            >
              <option value={6}>每頁 6 筆</option>
              <option value={12}>每頁 12 筆</option>
              <option value={24}>每頁 24 筆</option>
            </select>

            <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                title="卡片檢視"
                className={`p-1.5 rounded-md cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                title="清單檢視"
                className={`p-1.5 rounded-md cursor-pointer ${
                  viewMode === "list"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Product Catalog Content: Grid or List */}
      {pagedImages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
          目前分類與搜尋條件下沒有符合的映像檔（可切換至「全部」或點擊「同步伺服器映像檔」）。
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pagedImages.map((img) => {
            const isPulling = img.pull_status === "pulling";
            const isError = img.pull_status === "error";
            const isReady = img.is_pulled && !isPulling;

            return (
              <div
                key={img.id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-100 break-all">{img.name}</h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {img.size_gb != null && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] bg-slate-800 text-slate-300 border border-slate-700">
                          {img.size_gb} GB
                        </span>
                      )}
                      {renderStatusBadge(img)}
                    </div>
                  </div>

                  <div className="text-xs font-mono text-indigo-300 break-all">
                    {img.docker_image}
                  </div>
                  <p className="text-xs text-slate-400">{img.description || "無說明"}</p>

                  {img.used_by_containers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30">
                        使用中：{img.used_by_containers.join(", ")}
                      </span>
                    </div>
                  )}

                  {isPulling && (
                    <div className="pt-2 space-y-1.5">
                      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 transition-all duration-300"
                          style={{
                            width: `${Math.max(
                              5,
                              Math.min(100, Number(img.pull_percent ?? 8) || 8)
                            )}%`,
                          }}
                        />
                      </div>
                      <div className="text-xs text-indigo-300 font-mono">
                        {img.pull_progress || "正在背景下載中..."}
                      </div>
                    </div>
                  )}

                  {isError && img.pull_error && (
                    <div className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-300 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="break-all">{img.pull_error}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                  <div className="flex gap-1.5 text-[11px] text-slate-400">
                    {img.has_ssh && <span className="px-2 py-0.5 rounded bg-slate-800">SSH</span>}
                    {img.has_jupyter && (
                      <span className="px-2 py-0.5 rounded bg-slate-800">Jupyter</span>
                    )}
                    {img.has_codeserver && (
                      <span className="px-2 py-0.5 rounded bg-slate-800">code-server</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {!isReady && (
                      <button
                        disabled={isPulling}
                        onClick={() => void handlePull(img.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/40 disabled:opacity-50 cursor-pointer"
                      >
                        {isPulling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        {isPulling ? "下載中" : isError ? "重試 Pull" : "Pull"}
                      </button>
                    )}
                    <button
                      disabled={isPulling}
                      onClick={() => openDeleteModal(img)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      刪除
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 bg-slate-950/50">
              <tr>
                <th className="px-4 py-3">模板名稱 / Tag</th>
                <th className="px-4 py-3">大小</th>
                <th className="px-4 py-3">狀態</th>
                <th className="px-4 py-3">使用中容器</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {pagedImages.map((img) => {
                const isPulling = img.pull_status === "pulling";
                const isError = img.pull_status === "error";
                const isReady = img.is_pulled && !isPulling;
                return (
                  <tr key={img.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-100">{img.name}</div>
                      <div className="text-xs font-mono text-indigo-300 break-all">
                        {img.docker_image}
                      </div>
                      {isPulling && (
                        <div className="text-[11px] text-indigo-300 mt-1">
                          {img.pull_progress}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                      {img.size_gb != null ? `${img.size_gb} GB` : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{renderStatusBadge(img)}</td>
                    <td className="px-4 py-3 text-xs">
                      {img.used_by_containers.length > 0 ? (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                          {img.used_by_containers.join(", ")}
                        </span>
                      ) : (
                        <span className="text-slate-500">未使用</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {!isReady && (
                        <button
                          disabled={isPulling}
                          onClick={() => void handlePull(img.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/40 disabled:opacity-50 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {isError ? "重試" : "Pull"}
                        </button>
                      )}
                      <button
                        disabled={isPulling}
                        onClick={() => openDeleteModal(img)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        刪除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination Bar */}
      {filteredImages.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 pt-1">
          <span>
            顯示第 {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredImages.length)} 筆，共{" "}
            {filteredImages.length} 筆
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              上一頁
            </button>
            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setCurrentPage(p)}
                className={`px-2.5 py-1.5 rounded-lg font-medium cursor-pointer ${
                  p === safePage
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {p}
              </button>
            ))}
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 cursor-pointer"
            >
              下一頁
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Delete confirmation modal (with inline error feedback!) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">確認刪除映像檔模板</h3>
              <button
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {deleteError && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span className="break-all">{deleteError}</span>
              </div>
            )}

            <div className="text-sm text-slate-300 space-y-1">
              <div>模板：{deleteTarget.name}</div>
              <div className="text-xs font-mono text-indigo-300 break-all">
                {deleteTarget.docker_image}
              </div>
            </div>

            {deleteTarget.used_by_containers.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                注意：目前仍有容器（<strong>{deleteTarget.used_by_containers.join(", ")}</strong>
                ）使用此映像檔。即使該容器已停止，仍須先移除該容器才能從伺服器刪除實體映像檔。
              </div>
            )}

            <label className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200 cursor-pointer">
              <input
                type="checkbox"
                checked={removeFromHost}
                onChange={(e) => setRemoveFromHost(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>同時從工作站伺服器刪除實體映像檔（docker rmi）</strong>
                <br />
                不勾選則只移除平台列表項目，保留工作站硬碟檔案。
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white cursor-pointer"
              >
                {deleting ? "處理中..." : "確認刪除"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
