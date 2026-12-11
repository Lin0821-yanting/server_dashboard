import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Download,
  FileCode2,
  Hammer,
  Loader2,
  PackagePlus,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { ImageTemplate } from "../types";

export interface DockerfilePreset {
  id: string;
  label: string;
  defaultTag: string;
  content: string;
}

export const DOCKERFILE_PRESETS: DockerfilePreset[] = [
  {
    id: "pytorch-lab",
    label: "PyTorch 2.7 + CUDA 12.8（標準全配）",
    defaultTag: "lab-custom/pytorch-2.7:cuda12.8",
    content: `FROM pytorch/pytorch:2.7.1-cuda12.8-cudnn9-devel

ENV DEBIAN_FRONTEND=noninteractive

# 預先安裝 SSH、JupyterLab、code-server 與常用開發工具
RUN apt-get update -qq && \\
    apt-get install -y -qq --no-install-recommends \\
      openssh-server curl ca-certificates git vim htop tmux && \\
    rm -rf /var/lib/apt/lists/* && \\
    mkdir -p /var/run/sshd /workspace && \\
    sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config && \\
    sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config && \\
    pip install --no-cache-dir -q jupyterlab && \\
    curl -fsSL https://code-server.dev/install.sh | sh

# --- 在下方新增使用者所需的專屬套件 ---
# RUN pip install --no-cache-dir transformers accelerate datasets

WORKDIR /workspace
EXPOSE 22 8888 8080 6006`,
  },
  {
    id: "python-slim",
    label: "Python 3.12 輕量開發範本",
    defaultTag: "lab-custom/python312:dev",
    content: `FROM python:3.12-slim

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update -qq && \\
    apt-get install -y -qq --no-install-recommends \\
      openssh-server curl ca-certificates git vim && \\
    rm -rf /var/lib/apt/lists/* && \\
    mkdir -p /var/run/sshd /workspace && \\
    sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config && \\
    sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config && \\
    pip install --no-cache-dir -q jupyterlab && \\
    curl -fsSL https://code-server.dev/install.sh | sh

# --- 在下方新增使用者所需 Python 套件 ---
# RUN pip install --no-cache-dir numpy pandas scikit-learn

WORKDIR /workspace
EXPOSE 22 8888 8080 6006`,
  },
  {
    id: "ubuntu-2204",
    label: "Ubuntu 22.04 系統開發範本",
    defaultTag: "lab-custom/ubuntu2204:dev",
    content: `FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update -qq && \\
    apt-get install -y -qq --no-install-recommends \\
      openssh-server curl ca-certificates git vim python3 python3-pip && \\
    rm -rf /var/lib/apt/lists/* && \\
    mkdir -p /var/run/sshd /workspace && \\
    sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config && \\
    sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config && \\
    pip3 install --no-cache-dir -q jupyterlab && \\
    curl -fsSL https://code-server.dev/install.sh | sh

# --- 在下方加入額外 apt 或 pip 套件 ---
# RUN pip3 install --no-cache-dir requests tqdm

WORKDIR /workspace
EXPOSE 22 8888 8080 6006`,
  },
];

const DOCKERFILE_SNIPPETS = [
  {
    label: "+ apt 系統套件",
    code: "\nRUN apt-get update -qq && apt-get install -y -qq --no-install-recommends ffmpeg libgl1 && rm -rf /var/lib/apt/lists/*",
  },
  {
    label: "+ pip Python 套件",
    code: "\nRUN pip install --no-cache-dir transformers accelerate datasets",
  },
  {
    label: "+ ENV 環境變數",
    code: "\nENV HF_HOME=/workspace/.cache/huggingface",
  },
];

interface ImageTemplateModalProps {
  open: boolean;
  editingTemplate: ImageTemplate | null;
  onClose: () => void;
  onCompleted: (saved: ImageTemplate, actionMessage: string) => Promise<void>;
}

export function ImageTemplateModal({
  open,
  editingTemplate,
  onClose,
  onCompleted,
}: ImageTemplateModalProps) {
  const isEditing = editingTemplate !== null;
  const [sourceMode, setSourceMode] = useState<"registry" | "dockerfile">("registry");
  const [name, setName] = useState("");
  const [dockerImage, setDockerImage] = useState("");
  const [description, setDescription] = useState("");
  const [hasSsh, setHasSsh] = useState(true);
  const [hasJupyter, setHasJupyter] = useState(true);
  const [hasCodeserver, setHasCodeserver] = useState(true);
  const [dockerfileContent, setDockerfileContent] = useState(DOCKERFILE_PRESETS[0].content);
  const [submittingMode, setSubmittingMode] = useState<"save" | "prepare" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmittingMode(null);
    if (editingTemplate) {
      const usesDf = Boolean(
        editingTemplate.dockerfile_content && editingTemplate.dockerfile_content.trim()
      );
      setSourceMode(usesDf ? "dockerfile" : "registry");
      setName(editingTemplate.name);
      setDockerImage(editingTemplate.docker_image);
      setDescription(editingTemplate.description);
      setHasSsh(editingTemplate.has_ssh);
      setHasJupyter(editingTemplate.has_jupyter);
      setHasCodeserver(editingTemplate.has_codeserver);
      setDockerfileContent(
        usesDf ? editingTemplate.dockerfile_content ?? "" : DOCKERFILE_PRESETS[0].content
      );
    } else {
      setSourceMode("registry");
      setName("");
      setDockerImage("");
      setDescription("");
      setHasSsh(true);
      setHasJupyter(true);
      setHasCodeserver(true);
      setDockerfileContent(DOCKERFILE_PRESETS[0].content);
    }
  }, [open, editingTemplate]);

  if (!open) return null;

  const applyPreset = (preset: DockerfilePreset) => {
    setDockerfileContent(preset.content);
    if (!dockerImage.trim()) {
      setDockerImage(preset.defaultTag);
    }
  };

  const appendSnippet = (snippet: string) => {
    setDockerfileContent((prev) => `${prev.trimEnd()}${snippet}\n`);
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${dockerfileContent.slice(0, start)}  ${dockerfileContent.slice(end)}`;
      setDockerfileContent(next);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const submitForm = async (prepareImmediately: boolean) => {
    const cleanName = name.trim();
    const cleanTag = dockerImage.trim();
    const cleanDesc = description.trim();
    const cleanDf = sourceMode === "dockerfile" ? dockerfileContent.trim() : "";

    if (!cleanName || !cleanTag) {
      setError("請填寫模板顯示名稱與 Docker Image Tag");
      return;
    }
    if (sourceMode === "dockerfile" && !cleanDf) {
      setError("請撰寫 Dockerfile 內容，或點擊上方「載入預設範本」");
      return;
    }

    setError(null);
    setSubmittingMode(prepareImmediately ? "prepare" : "save");
    try {
      let saved: ImageTemplate;
      if (isEditing && editingTemplate) {
        saved = await api.updateImage(editingTemplate.id, {
          name: cleanName,
          docker_image: cleanTag,
          description: cleanDesc,
          has_ssh: hasSsh,
          has_jupyter: hasJupyter,
          has_codeserver: hasCodeserver,
          dockerfile_content: sourceMode === "dockerfile" ? cleanDf : "",
        });
      } else {
        saved = await api.createImage({
          name: cleanName,
          docker_image: cleanTag,
          description: cleanDesc,
          has_ssh: hasSsh,
          has_jupyter: hasJupyter,
          has_codeserver: hasCodeserver,
          dockerfile_content: sourceMode === "dockerfile" ? cleanDf : null,
        });
      }

      let message = isEditing
        ? `已更新模板「${saved.name}」。`
        : `已儲存模板「${saved.name}」。`;

      if (prepareImmediately) {
        if (sourceMode === "dockerfile") {
          const built = await api.buildImage(saved.id);
          if (built.pull_status === "pulling") {
            message = `${isEditing ? "已更新" : "已建立"}模板「${built.name}」，並開始透過 Dockerfile 建置「${built.docker_image}」（每 2 秒更新進度）。`;
          } else {
            message = `映像檔「${built.docker_image}」已依據 Dockerfile 建置完成並就緒。`;
          }
          saved = built;
        } else if (saved.is_pulled) {
          message = `${isEditing ? "已更新" : "已新增"}模板「${saved.name}」（工作站本機已存在此映像檔，狀態為已就緒）。`;
        } else {
          const pulled = await api.pullImage(saved.id);
          if (pulled.pull_status === "pulling") {
            message = `${isEditing ? "已更新" : "已新增"}模板「${pulled.name}」並開始於背景拉取「${pulled.docker_image}」。`;
          } else {
            message = `映像檔「${pulled.docker_image}」已就緒。`;
          }
          saved = pulled;
        }
      }

      await onCompleted(saved, message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存映像檔模板失敗");
    } finally {
      setSubmittingMode(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-3xl max-h-[92vh] rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
          <div>
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <FileCode2 className="w-5 h-5 text-indigo-400" />
              {isEditing ? `編輯映像檔模板：${editingTemplate?.name}` : "新增映像檔模板"}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              可選擇直接從 Docker Registry 拉取，或線上編輯 Dockerfile 為特定使用者預裝套件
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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm(true);
          }}
          className="p-6 space-y-4 overflow-y-auto"
        >
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Source Mode Switcher */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-400">映像檔建立來源</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                translate="no"
                onClick={() => setSourceMode("registry")}
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                  sourceMode === "registry"
                    ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                    : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                }`}
              >
                <Download className="w-4 h-4 shrink-0" />
                <div>
                  <div className="text-xs font-semibold">從 Registry 拉取 (Pull)</div>
                  <div className="text-[11px] text-slate-400">使用 Docker Hub / NGC 官方映像檔</div>
                </div>
              </button>

              <button
                type="button"
                translate="no"
                onClick={() => setSourceMode("dockerfile")}
                className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                  sourceMode === "dockerfile"
                    ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                    : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                }`}
              >
                <Hammer className="w-4 h-4 shrink-0" />
                <div>
                  <div className="text-xs font-semibold">自訂 Dockerfile 建置 (Build)</div>
                  <div className="text-[11px] text-slate-400">預先寫入系統套件、pip 套件與環境變數</div>
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">模板顯示名稱</label>
              <input
                type="text"
                required
                placeholder={
                  sourceMode === "dockerfile"
                    ? "例如：User1 專用 PyTorch + VLM 環境"
                    : "例如：PyTorch 2.7 + CUDA 12.8"
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                {sourceMode === "dockerfile" ? "建置輸出 Image Tag" : "Docker Image Tag"}
              </label>
              <input
                type="text"
                required
                placeholder={
                  sourceMode === "dockerfile"
                    ? "例如：lab-custom/user1-vlm:1.0"
                    : "例如：python:3.12-slim 或 ubuntu:22.04"
                }
                value={dockerImage}
                onChange={(e) => setDockerImage(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">環境說明</label>
            <input
              type="text"
              placeholder="選填，說明此環境預裝的工具、PyTorch 版本或適用專題"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-5 text-sm text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={hasSsh} onChange={(e) => setHasSsh(e.target.checked)} />
              <span>支援 SSH (Port 22)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasJupyter}
                onChange={(e) => setHasJupyter(e.target.checked)}
              />
              <span>支援 JupyterLab (Port 8888)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasCodeserver}
                onChange={(e) => setHasCodeserver(e.target.checked)}
              />
              <span>支援 Web VS Code (Port 8080)</span>
            </label>
          </div>

          {sourceMode === "dockerfile" && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-indigo-300 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Dockerfile 編輯器（可先載入範本再增補套件）
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {dockerfileContent.split("\n").length} 行 · Tab 可縮排
                </span>
              </div>

              {/* Preset loaders */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400 mr-1">載入預設範本：</span>
                {DOCKERFILE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-900 hover:border-indigo-500/60 text-[11px] text-slate-200 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {/* Snippet inserters */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400 inline-flex items-center gap-1 mr-1">
                  <PackagePlus className="w-3 h-3" />
                  快速插入語法：
                </span>
                {DOCKERFILE_SNIPPETS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => appendSnippet(s.code)}
                    className="px-2 py-0.5 rounded border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-[11px] text-indigo-300 cursor-pointer"
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <textarea
                value={dockerfileContent}
                onChange={(e) => setDockerfileContent(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                spellCheck={false}
                rows={13}
                className="w-full rounded-lg border p-3.5 text-xs font-mono leading-relaxed terminal-surface focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />

              <p className="text-[11px] text-slate-400">
                提示：範本內已預先封裝 <code className="text-indigo-300">openssh-server</code>、
                <code className="text-indigo-300">jupyterlab</code> 與{" "}
                <code className="text-indigo-300">code-server</code>
                ，後續分配容器給同學時即可秒級啟動無需現場等待安裝。
              </p>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              disabled={submittingMode !== null}
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              translate="no"
              disabled={submittingMode !== null}
              onClick={() => void submitForm(false)}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 cursor-pointer"
            >
              <span>{submittingMode === "save" ? "儲存中..." : "僅儲存模板"}</span>
            </button>
            <button
              type="submit"
              translate="no"
              disabled={submittingMode !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
            >
              <span
                key={submittingMode === "prepare" ? "spin" : sourceMode}
                className="inline-flex items-center"
              >
                {submittingMode === "prepare" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : sourceMode === "dockerfile" ? (
                  <Hammer className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
              </span>
              <span>
                {submittingMode === "prepare"
                  ? sourceMode === "dockerfile"
                    ? "儲存並啟動建置中..."
                    : "建立並拉取中..."
                  : sourceMode === "dockerfile"
                  ? "儲存並建置 Image"
                  : "儲存並立即拉取"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
