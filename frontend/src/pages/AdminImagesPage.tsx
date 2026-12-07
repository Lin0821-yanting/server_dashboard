import React, { useEffect, useState } from "react";
import { Download, HardDrive, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "../api/client";
import type { ImageTemplate } from "../types";

export function AdminImagesPage() {
  const [images, setImages] = useState<ImageTemplate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState("");
  const [dockerImage, setDockerImage] = useState("");
  const [description, setDescription] = useState("");
  const [hasSsh, setHasSsh] = useState(true);
  const [hasJupyter, setHasJupyter] = useState(true);
  const [hasCodeserver, setHasCodeserver] = useState(true);

  const load = async () => {
    try {
      setImages(await api.listImages());
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法載入映像檔列表");
    }
  };

  useEffect(() => {
    void load();
  }, []);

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
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "新增映像檔失敗");
    }
  };

  const handlePull = async (id: number) => {
    setError(null);
    setNotice(null);
    try {
      const updated = await api.pullImage(id);
      if (!updated.is_pulled) {
        setNotice(`已觸發背景拉取映像檔「${updated.docker_image}」（大型 CUDA 映像檔需數分鐘，可稍後點擊重新整理確認就緒狀態）`);
      } else {
        setNotice(`映像檔「${updated.docker_image}」已就緒。`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "拉取映像檔失敗");
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await api.deleteImage(id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "刪除映像檔失敗");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <HardDrive className="w-6 h-6 text-indigo-400" />
            映像檔模板管理
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            管理實驗室標準化 Docker 開發環境模板（PyTorch / TensorFlow / Conda）
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            重新整理狀態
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {images.map((img) => (
          <div
            key={img.id}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-slate-100">{img.name}</h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs border ${
                    img.is_pulled
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {img.is_pulled ? "已就緒" : "待拉取"}
                </span>
              </div>
              <div className="text-xs font-mono text-indigo-300 mt-1">{img.docker_image}</div>
              <p className="text-xs text-slate-400 mt-2">{img.description || "無說明"}</p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
              <div className="flex gap-1.5 text-[11px] text-slate-400">
                {img.has_ssh && <span className="px-2 py-0.5 rounded bg-slate-800">SSH</span>}
                {img.has_jupyter && <span className="px-2 py-0.5 rounded bg-slate-800">Jupyter</span>}
                {img.has_codeserver && (
                  <span className="px-2 py-0.5 rounded bg-slate-800">code-server</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {!img.is_pulled && (
                  <button
                    onClick={() => void handlePull(img.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/40 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Pull
                  </button>
                )}
                <button
                  onClick={() => void handleDelete(img.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  刪除
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
