import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  FileCode2,
  FolderSync,
  Hammer,
  HardDrive,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { ImageTemplateModal } from "../components/ImageTemplateModal";
import { Pagination } from "../components/Pagination";
import type { ImageBuildLogsOut, ImageHostSummary, ImageTemplate } from "../types";

type CategoryTab = "dev" | "in_use" | "pending" | "infra" | "all";
type ViewMode = "grid" | "list";

export function AdminImagesPage() {
  const [images, setImages] = useState<ImageTemplate[]>([]);
  const [hostSummary, setHostSummary] = useState<ImageHostSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ImageTemplate | null>(null);

  // Build Logs modal
  const [buildLogTarget, setBuildLogTarget] = useState<ImageTemplate | null>(null);
  const [buildLogs, setBuildLogs] = useState<ImageBuildLogsOut | null>(null);
  const [preparingIds, setPreparingIds] = useState<number[]>([]);
  const buildLogPreRef = useRef<HTMLPreElement | null>(null);
  const lastLogStatusRef = useRef<string | null>(null);

  // Catalog view, filter, search & pagination
  const [category, setCategory] = useState<CategoryTab>("dev");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [pageSize, setPageSize] = useState<number>(6);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [focusImageId, setFocusImageId] = useState<number | null>(null);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState<ImageTemplate | null>(null);
  const [removeFromHost, setRemoveFromHost] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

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

  const pullingImages = useMemo(
    () => images.filter((img) => img.pull_status === "pulling"),
    [images]
  );

  const hasPulling = pullingImages.length > 0;
  useEffect(() => {
    if (!hasPulling) return;
    const timer = window.setInterval(() => {
      void load(false);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hasPulling, load]);

  // Poll build logs when build log modal is open
  useEffect(() => {
    if (!buildLogTarget) {
      lastLogStatusRef.current = null;
      return;
    }
    let active = true;
    const fetchLogs = async () => {
      try {
        const res = await api.getImageBuildLogs(buildLogTarget.id);
        if (!active) return;
        setBuildLogs(res);
        if (lastLogStatusRef.current === "pulling" && res.pull_status !== "pulling") {
          void load(false);
        }
        lastLogStatusRef.current = res.pull_status;
      } catch {
        // ignore transient poll failures
      }
    };
    void fetchLogs();
    const timer = window.setInterval(() => {
      void fetchLogs();
    }, 1500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [buildLogTarget, load]);

  useEffect(() => {
    if (buildLogPreRef.current) {
      buildLogPreRef.current.scrollTop = buildLogPreRef.current.scrollHeight;
    }
  }, [buildLogs?.lines]);

  const counts = useMemo(() => {
    return {
      dev: images.filter((i) => !i.is_infra).length,
      in_use: images.filter((i) => (i.used_by_containers ?? []).length > 0).length,
      pending: images.filter((i) => !i.is_pulled).length,
      infra: images.filter((i) => i.is_infra).length,
      all: images.length,
    };
  }, [images]);

  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return images.filter((img) => {
      const usedBy = img.used_by_containers ?? [];
      if (category === "dev" && img.is_infra) return false;
      if (category === "in_use" && usedBy.length === 0) return false;
      if (category === "pending" && img.is_pulled) return false;
      if (category === "infra" && !img.is_infra) return false;

      if (!q) return true;
      return (
        img.name.toLowerCase().includes(q) ||
        img.docker_image.toLowerCase().includes(q) ||
        usedBy.some((c) => c.toLowerCase().includes(q))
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
    if (focusImageId !== null) return;
    setCurrentPage(1);
  }, [category, searchQuery, pageSize, focusImageId]);

  useEffect(() => {
    if (focusImageId === null) return;
    const idx = filteredImages.findIndex((img) => img.id === focusImageId);
    if (idx >= 0) {
      const targetPage = Math.floor(idx / pageSize) + 1;
      setCurrentPage(targetPage);
      setFocusImageId(null);
    }
  }, [filteredImages, focusImageId, pageSize]);

  const handleSync = async () => {
    setError(null);
    setNotice(null);
    setSyncing(true);
    try {
      const res = await api.syncImages(true);
      setImages(Array.isArray(res.images) ? res.images : []);
      const summary = await api.getImageHostSummary();
      setHostSummary(summary);
      setNotice(`已完成伺服器映像檔同步：新增 ${res.added} 個、更新 ${res.updated} 個映像檔。`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "同步工作站映像檔失敗");
    } finally {
      setSyncing(false);
    }
  };

  const handlePrepare = async (img: ImageTemplate) => {
    setError(null);
    setNotice(null);
    const isDf = img.build_source === "dockerfile" || Boolean(img.dockerfile_content?.trim());
    setPreparingIds((prev) => (prev.includes(img.id) ? prev : [...prev, img.id]));
    try {
      const updated = isDf ? await api.buildImage(img.id) : await api.pullImage(img.id);
      if (isDf) {
        setBuildLogs(null);
        setBuildLogTarget(updated);
      }
      if (updated.pull_status === "pulling") {
        setNotice(
          isDf
            ? `已開始透過自訂 Dockerfile 建置「${updated.docker_image}」，已開啟即時建置日誌視窗。`
            : `已開始於背景拉取「${updated.docker_image}」，頁面每 2 秒會自動更新下載進度。`
        );
      } else if (updated.pull_status === "ready") {
        setNotice(
          isDf
            ? `映像檔「${updated.docker_image}」建置完成並就緒（已使用最新快取／完成打包）。`
            : `映像檔「${updated.docker_image}」已就緒。`
        );
      }
      await load(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : isDf ? "建置映像檔失敗" : "拉取映像檔失敗");
    } finally {
      setPreparingIds((prev) => prev.filter((id) => id !== img.id));
    }
  };

  const openCreateModal = () => {
    setEditingTemplate(null);
    setModalOpen(true);
  };

  const openEditModal = (img: ImageTemplate) => {
    setEditingTemplate(img);
    setModalOpen(true);
  };

  const handleModalCompleted = async (saved: ImageTemplate, actionMessage: string) => {
    setModalOpen(false);
    setEditingTemplate(null);
    setError(null);
    setNotice(actionMessage);
    setSearchQuery("");
    setCategory(saved.is_infra ? "infra" : "dev");
    setFocusImageId(saved.id);
    const isDf = saved.build_source === "dockerfile" || Boolean(saved.dockerfile_content?.trim());
    if (isDf && saved.pull_status === "pulling") {
      setBuildLogs(null);
      setBuildLogTarget(saved);
    }
    await load(false);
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
    const isDf = img.build_source === "dockerfile" || Boolean(img.dockerfile_content?.trim());
    const isPulling = img.pull_status === "pulling";
    const isError = img.pull_status === "error";
    const isReady = img.is_pulled && !isPulling;

    if (isPulling) {
      return (
        <span
          key="pulling"
          translate="no"
          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs border bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
        >
          <span className="inline-flex items-center">
            <Loader2 className="w-3 h-3 animate-spin" />
          </span>
          <span>{isDf ? "建置中" : "拉取中"}</span>
        </span>
      );
    }
    if (isReady) {
      return (
        <span
          key="ready"
          translate="no"
          className="px-2.5 py-0.5 rounded-full text-xs border bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
        >
          <span>已就緒</span>
        </span>
      );
    }
    if (isError) {
      return (
        <span
          key="error"
          translate="no"
          className="px-2.5 py-0.5 rounded-full text-xs border bg-rose-500/15 text-rose-300 border-rose-500/30"
        >
          <span>{isDf ? "建置失敗" : "拉取失敗"}</span>
        </span>
      );
    }
    return (
      <span
        key="idle"
        translate="no"
        className="px-2.5 py-0.5 rounded-full text-xs border bg-amber-500/15 text-amber-300 border-amber-500/30"
      >
        <span>{isDf ? "待建置" : "待拉取"}</span>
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
            管理實驗室開發映像檔，支援 Registry 拉取、自訂 Dockerfile 建置與同步伺服器現有環境
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            translate="no"
            onClick={() => void load(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 cursor-pointer"
          >
            <span className="inline-flex items-center">
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </span>
            <span>{refreshing ? "更新中..." : "重新整理"}</span>
          </button>
          <button
            type="button"
            translate="no"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white cursor-pointer"
          >
            <span className="inline-flex items-center">
              <Plus className="w-4 h-4" />
            </span>
            <span>新增映像檔 / Dockerfile</span>
          </button>
        </div>
      </div>

      {/* Simplified 3-metric Summary + One-click Sync */}
      {hostSummary && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1 min-w-[260px]">
            <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3.5 py-2.5">
              <div className="text-xs text-slate-400">伺服器本機映像檔</div>
              <div translate="no" className="text-lg font-bold text-sky-300 mt-0.5">
                <span>{hostSummary.host_image_count} 個</span>
                {hostSummary.host_total_size_gb > 0 && (
                  <span className="text-xs font-normal text-slate-400 ml-1.5">
                    ({hostSummary.host_total_size_gb} GB)
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3.5 py-2.5">
              <div className="text-xs text-slate-400">UI 已就緒 / 納管數量</div>
              <div translate="no" className="text-lg font-bold text-emerald-300 mt-0.5">
                <span>
                  {hostSummary.ready_count} / {hostSummary.managed_count} 個
                </span>
              </div>
            </div>

            <div className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3.5 py-2.5">
              <div className="text-xs text-slate-400">容器正在使用中</div>
              <div translate="no" className="text-lg font-bold text-amber-300 mt-0.5">
                <span>{hostSummary.in_use_count} 個</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            translate="no"
            disabled={syncing}
            onClick={() => void handleSync()}
            title="掃描伺服器現有 Docker Image 並更新至下方清單"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-sky-600/20 text-sky-300 border border-sky-500/30 hover:bg-sky-600/30 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <span key={syncing ? "syncing" : "idle"} className="inline-flex items-center">
              {syncing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderSync className="w-4 h-4" />
              )}
            </span>
            <span>{syncing ? "同步掃描中..." : "同步伺服器映像檔"}</span>
          </button>
        </div>
      )}

      {/* Active Pulling / Building Progress Banner */}
      {pullingImages.length > 0 && (
        <div
          translate="no"
          className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
            <span className="inline-flex items-center">
              <Loader2 className="w-4 h-4 animate-spin" />
            </span>
            <span>背景映像檔拉取 / 建置進行中（{pullingImages.length} 項）</span>
          </div>
          <div className="space-y-2.5">
            {pullingImages.map((pImg) => {
              const pct = Math.max(5, Math.min(100, Number(pImg.pull_percent ?? 8) || 8));
              const isDf = pImg.build_source === "dockerfile" || Boolean(pImg.dockerfile_content?.trim());
              return (
                <div
                  key={pImg.id}
                  className="rounded-lg border border-indigo-500/25 bg-slate-950/60 p-3 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-100 flex items-center gap-1.5">
                      {isDf && <FileCode2 className="w-3.5 h-3.5 text-violet-400" />}
                      {pImg.name}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-indigo-300">{pImg.docker_image}</span>
                      {isDf && (
                        <button
                          type="button"
                          onClick={() => {
                            setBuildLogs(null);
                            setBuildLogTarget(pImg);
                          }}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 cursor-pointer"
                        >
                          查看建置日誌
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-mono text-indigo-300">
                    {pImg.pull_progress || (isDf ? "正在建置中..." : "正在背景下載中...")}
                  </div>
                </div>
              );
            })}
          </div>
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

      {/* E-commerce Catalog Toolbar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "dev", label: "開發環境", count: counts.dev },
                { id: "in_use", label: "使用中", count: counts.in_use },
                { id: "pending", label: "待拉取 / 建置", count: counts.pending },
                { id: "infra", label: "系統服務", count: counts.infra },
                { id: "all", label: "全部", count: counts.all },
              ] as { id: CategoryTab; label: string; count: number }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                translate="no"
                onClick={() => setCategory(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  category === tab.id
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <span>{tab.label}</span>
                <span className="ml-1">({tab.count})</span>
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
                    : "text-slate-400 hover:text-slate-100"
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
                    : "text-slate-400 hover:text-slate-100"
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
            const isDf = img.build_source === "dockerfile" || Boolean(img.dockerfile_content?.trim());
            const isPulling = img.pull_status === "pulling";
            const isError = img.pull_status === "error";
            const isReady = img.is_pulled && !isPulling;
            const usedBy = img.used_by_containers ?? [];

            return (
              <div
                key={img.id}
                className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-100 break-all">{img.name}</h3>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                      {isDf && (
                        <span
                          translate="no"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-violet-500/15 text-violet-300 border border-violet-500/30"
                        >
                          <FileCode2 className="w-3 h-3" />
                          <span>Dockerfile</span>
                        </span>
                      )}
                      {img.size_gb != null && (
                        <span
                          translate="no"
                          className="px-2 py-0.5 rounded-full text-[11px] bg-slate-800 text-slate-300 border border-slate-700"
                        >
                          {img.size_gb} GB
                        </span>
                      )}
                      {renderStatusBadge(img)}
                    </div>
                  </div>

                  <div translate="no" className="text-xs font-mono text-indigo-300 break-all">
                    {img.docker_image}
                  </div>
                  <p className="text-xs text-slate-400">{img.description || "無說明"}</p>

                  {usedBy.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-sky-500/15 text-sky-300 border border-sky-500/30">
                        使用中：{usedBy.join(", ")}
                      </span>
                    </div>
                  )}

                  {isPulling && (
                    <div translate="no" className="pt-2 space-y-1.5">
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
                        {img.pull_progress || (isDf ? "正在建置中..." : "正在背景下載中...")}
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

                <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  <div translate="no" className="flex flex-wrap gap-1.5 text-[11px] text-slate-400">
                    {img.has_ssh && <span className="px-2 py-0.5 rounded bg-slate-800">SSH</span>}
                    {img.has_jupyter && (
                      <span className="px-2 py-0.5 rounded bg-slate-800">Jupyter</span>
                    )}
                    {img.has_codeserver && (
                      <span className="px-2 py-0.5 rounded bg-slate-800">code-server</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      translate="no"
                      disabled={isPulling}
                      onClick={() => openEditModal(img)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                      <span className="inline-flex items-center">
                        <Pencil className="w-3 h-3" />
                      </span>
                      <span>編輯</span>
                    </button>

                    {isDf && (
                      <button
                        type="button"
                        translate="no"
                        onClick={() => {
                          setBuildLogs(null);
                          setBuildLogTarget(img);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
                      >
                        <span className="inline-flex items-center">
                          <Terminal className="w-3 h-3" />
                        </span>
                        <span>建置日誌</span>
                      </button>
                    )}

                    {(!isReady || isDf) && (
                      <button
                        type="button"
                        translate="no"
                        disabled={isPulling || preparingIds.includes(img.id)}
                        onClick={() => void handlePrepare(img)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/40 disabled:opacity-50 cursor-pointer"
                      >
                        <span
                          key={isPulling || preparingIds.includes(img.id) ? "spin" : isDf ? "build" : "dl"}
                          className="inline-flex items-center"
                        >
                          {isPulling || preparingIds.includes(img.id) ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isDf ? (
                            <Hammer className="w-3.5 h-3.5" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span>
                          {preparingIds.includes(img.id)
                            ? "啟動中..."
                            : isPulling
                            ? isDf
                              ? "建置中"
                              : "下載中"
                            : isDf
                            ? isReady
                              ? "重新建置"
                              : isError
                              ? "重試建置"
                              : "立即建置"
                            : isError
                            ? "重試拉取"
                            : "立即拉取"}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      translate="no"
                      disabled={isPulling}
                      onClick={() => openDeleteModal(img)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
                    >
                      <span className="inline-flex items-center">
                        <Trash2 className="w-3.5 h-3.5" />
                      </span>
                      <span>刪除</span>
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
                const isDf = img.build_source === "dockerfile" || Boolean(img.dockerfile_content?.trim());
                const isPulling = img.pull_status === "pulling";
                const isError = img.pull_status === "error";
                const isReady = img.is_pulled && !isPulling;
                const usedBy = img.used_by_containers ?? [];
                return (
                  <tr key={img.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 font-medium text-slate-100">
                        <span>{img.name}</span>
                        {isDf && (
                          <span
                            translate="no"
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] bg-violet-500/15 text-violet-300 border border-violet-500/30"
                          >
                            Dockerfile
                          </span>
                        )}
                      </div>
                      <div translate="no" className="text-xs font-mono text-indigo-300 break-all">
                        {img.docker_image}
                      </div>
                      {isPulling && (
                        <div translate="no" className="text-[11px] text-indigo-300 mt-1">
                          {img.pull_progress}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-300 whitespace-nowrap">
                      {img.size_gb != null ? `${img.size_gb} GB` : "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{renderStatusBadge(img)}</td>
                    <td className="px-4 py-3 text-xs">
                      {usedBy.length > 0 ? (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                          {usedBy.join(", ")}
                        </span>
                      ) : (
                        <span className="text-slate-500">未使用</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        translate="no"
                        disabled={isPulling}
                        onClick={() => openEditModal(img)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-slate-800 text-slate-300 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        <span className="inline-flex items-center">
                          <Pencil className="w-3 h-3" />
                        </span>
                        <span>編輯</span>
                      </button>
                      {(!isReady || isDf) && (
                        <button
                          type="button"
                          translate="no"
                          disabled={isPulling || preparingIds.includes(img.id)}
                          onClick={() => void handlePrepare(img)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/40 disabled:opacity-50 cursor-pointer"
                        >
                          <span
                            key={isPulling || preparingIds.includes(img.id) ? "spin" : isDf ? "build" : "dl"}
                            className="inline-flex items-center"
                          >
                            {isPulling || preparingIds.includes(img.id) ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isDf ? (
                              <Hammer className="w-3.5 h-3.5" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <span>
                            {preparingIds.includes(img.id)
                              ? "啟動中..."
                              : isPulling
                              ? isDf
                                ? "建置中"
                                : "下載中"
                              : isDf
                              ? isReady
                                ? "重建"
                                : "建置"
                              : isError
                              ? "重試"
                              : "拉取"}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        translate="no"
                        disabled={isPulling}
                        onClick={() => openDeleteModal(img)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 cursor-pointer"
                      >
                        <span className="inline-flex items-center">
                          <Trash2 className="w-3.5 h-3.5" />
                        </span>
                        <span>刪除</span>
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
      <Pagination
        page={safePage}
        pageSize={pageSize}
        total={filteredImages.length}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />

      {/* Create / Edit Dockerfile Template Modal */}
      <ImageTemplateModal
        open={modalOpen}
        editingTemplate={editingTemplate}
        onClose={() => {
          setModalOpen(false);
          setEditingTemplate(null);
        }}
        onCompleted={handleModalCompleted}
      />

      {/* Build Logs Modal */}
      {buildLogTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-3xl max-h-[85vh] rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-indigo-400" />
                    Dockerfile 建置日誌：{buildLogTarget.name}
                  </h3>
                  <span
                    translate="no"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                      buildLogs?.pull_status === "pulling"
                        ? "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                        : buildLogs?.pull_status === "ready"
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : buildLogs?.pull_status === "error"
                        ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                        : "bg-slate-800 text-slate-300 border-slate-700"
                    }`}
                  >
                    {buildLogs?.pull_status === "pulling" && (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    )}
                    <span>
                      {buildLogs?.pull_status === "pulling"
                        ? "建置中（每 1.5 秒自動更新）"
                        : buildLogs?.pull_status === "ready"
                        ? "建置完成（已就緒）"
                        : buildLogs?.pull_status === "error"
                        ? "建置失敗"
                        : "待建置 / 載入中"}
                    </span>
                  </span>
                </div>
                <div className="text-xs font-mono text-indigo-300 mt-0.5">
                  {buildLogTarget.docker_image}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBuildLogTarget(null)}
                className="text-slate-400 hover:text-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {buildLogs?.error && (
              <div className="mx-5 mt-4 rounded-lg border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
                錯誤：{buildLogs.error}
              </div>
            )}
            <pre
              ref={buildLogPreRef}
              className="m-5 p-4 rounded-xl border text-xs font-mono terminal-surface overflow-auto flex-1 whitespace-pre-wrap leading-relaxed min-h-[260px]"
            >
              {buildLogs && buildLogs.lines.length > 0
                ? buildLogs.lines.join("\n")
                : buildLogs?.pull_status === "pulling"
                ? "正在等待 Docker Build 輸出第一步紀錄..."
                : "（尚無本次執行期的建置日誌輸出）"}
            </pre>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">確認刪除映像檔模板</h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-slate-400 hover:text-slate-100 cursor-pointer"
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
              <div translate="no" className="text-xs font-mono text-indigo-300 break-all">
                {deleteTarget.docker_image}
              </div>
            </div>

            {(deleteTarget.used_by_containers ?? []).length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                注意：目前仍有容器（
                <strong>{(deleteTarget.used_by_containers ?? []).join(", ")}</strong>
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
                translate="no"
                disabled={deleting}
                onClick={() => void confirmDelete()}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white cursor-pointer"
              >
                <span>{deleting ? "處理中..." : "確認刪除"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
