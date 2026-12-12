import { useEffect, useState } from "react";
import {
  AlertCircle,
  Download,
  FileCode2,
  Hammer,
  Layers,
  Loader2,
  PackagePlus,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { ImageTemplate } from "../types";
import { DockerfileEditor } from "./DockerfileEditor";

export interface DockerfilePreset {
  id: string;
  label: string;
  defaultBaseImage: string;
  defaultOutputTag: string;
  content: string;
}

const BASE_IMAGE_EXAMPLES = [
  "ubuntu:22.04",
  "python:3.12-slim",
  "debian:bookworm-slim",
  "nvidia/cuda:12.8.0-devel-ubuntu22.04",
];

export const DOCKERFILE_PRESETS: DockerfilePreset[] = [
  {
    id: "general-linux",
    label: "通用基礎範本（含 SSH + Web VS Code）",
    defaultBaseImage: "<請填入基礎Image名稱:標籤>",
    defaultOutputTag: "lab-custom/my-env:1.0",
    content: `# ▼ 在 FROM 後方填寫你要拉取當基底的 Image 名稱與標籤
# 例如：ubuntu:22.04、python:3.12-slim、nvidia/cuda:12.8.0-devel-ubuntu22.04
FROM <請填入基礎Image名稱:標籤>

ENV DEBIAN_FRONTEND=noninteractive

# === 1. 平台基礎連線工具（SSH / Web VS Code）===
RUN apt-get update -qq && \\
    apt-get install -y -qq --no-install-recommends \\
      openssh-server curl ca-certificates git vim htop tmux && \\
    rm -rf /var/lib/apt/lists/* && \\
    mkdir -p /var/run/sshd /workspace && \\
    sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config && \\
    sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config && \\
    curl -fsSL https://code-server.dev/install.sh | sh

# === 2. 在下方新增使用者所需的 ENV、系統套件或 Python 套件 ===
# ENV HF_HOME=/workspace/.cache/huggingface
# RUN apt-get update -qq && apt-get install -y -qq ffmpeg libgl1 && rm -rf /var/lib/apt/lists/*
# RUN pip install --no-cache-dir numpy pandas

WORKDIR /workspace
EXPOSE 22 8888 8080 6006`,
  },
  {
    id: "python-jupyter",
    label: "Python 環境範本（含 SSH + Jupyter + VS Code）",
    defaultBaseImage: "python:3.12-slim",
    defaultOutputTag: "lab-custom/python-dev:1.0",
    content: `# ▼ FROM 後方填入要拉取的 Python / Conda / CUDA 基礎 Image
FROM python:3.12-slim

ENV DEBIAN_FRONTEND=noninteractive

# === 1. 預裝 SSH、JupyterLab 與 Web VS Code ===
RUN apt-get update -qq && \\
    apt-get install -y -qq --no-install-recommends \\
      openssh-server curl ca-certificates git vim htop && \\
    rm -rf /var/lib/apt/lists/* && \\
    mkdir -p /var/run/sshd /workspace && \\
    sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config && \\
    sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config && \\
    pip install --no-cache-dir -q jupyterlab && \\
    curl -fsSL https://code-server.dev/install.sh | sh

# === 2. 在下方加入此環境專屬的 Python 套件與變數 ===
# ENV PYTHONUNBUFFERED=1
# RUN pip install --no-cache-dir transformers accelerate datasets

WORKDIR /workspace
EXPOSE 22 8888 8080 6006`,
  },
  {
    id: "minimal-blank",
    label: "極簡空白範本（完全自行編寫）",
    defaultBaseImage: "<請填入基礎Image名稱:標籤>",
    defaultOutputTag: "lab-custom/minimal:1.0",
    content: `# ▼ FROM 後方直接填寫要拉取的基底 Image 名稱（如 ubuntu:22.04）
FROM <請填入基礎Image名稱:標籤>

ENV DEBIAN_FRONTEND=noninteractive

# 在下方撰寫所需的 RUN / ENV / COPY 指令
RUN apt-get update -qq && apt-get install -y -qq openssh-server curl && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace
EXPOSE 22 8888 8080`,
  },
];

const DOCKERFILE_SNIPPETS = [
  {
    label: "+ apt 系統套件",
    code: "\nRUN apt-get update -qq && apt-get install -y -qq --no-install-recommends ffmpeg libgl1 && rm -rf /var/lib/apt/lists/*",
  },
  {
    label: "+ pip Python 套件",
    code: "\nRUN pip install --no-cache-dir numpy pandas scikit-learn",
  },
  {
    label: "+ ENV 環境變數",
    code: "\nENV MY_ENV=value",
  },
];

function extractFromImage(dockerfile: string): string {
  const match = /^\s*FROM\s+([^\s#]+)/im.exec(dockerfile);
  return match ? match[1] : "";
}

function replaceFromImage(dockerfile: string, nextBaseImage: string): string {
  const clean = nextBaseImage.trim() || "<請填入基礎Image名稱:標籤>";
  if (/^\s*FROM\s+[^\s#]+/im.test(dockerfile)) {
    return dockerfile.replace(/^(\s*FROM\s+)([^\s#]+)/im, `$1${clean}`);
  }
  return `FROM ${clean}\n\n${dockerfile}`;
}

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
  const [removeOldHostImage, setRemoveOldHostImage] = useState(false);
  const [submittingMode, setSubmittingMode] = useState<"save" | "prepare" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSubmittingMode(null);
    setRemoveOldHostImage(false);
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

  const currentFromValue = extractFromImage(dockerfileContent);
  const baseImageInputValue =
    currentFromValue.startsWith("<") && currentFromValue.endsWith(">") ? "" : currentFromValue;
  const oldTagChanged =
    isEditing &&
    editingTemplate !== null &&
    dockerImage.trim().length > 0 &&
    dockerImage.trim() !== editingTemplate.docker_image;
  const oldUsedBy = editingTemplate?.used_by_containers ?? [];

  const applyBaseImage = (baseImg: string) => {
    setDockerfileContent((prev) => replaceFromImage(prev, baseImg));
  };

  const applyPreset = (preset: DockerfilePreset) => {
    setDockerfileContent(preset.content);
    if (!dockerImage.trim()) {
      setDockerImage(preset.defaultOutputTag);
    }
  };

  const appendSnippet = (snippet: string) => {
    setDockerfileContent((prev) => `${prev.trimEnd()}${snippet}\n`);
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
    if (sourceMode === "dockerfile") {
      if (!cleanDf) {
        setError("請撰寫 Dockerfile 內容，或點擊左側載入預設範本");
        return;
      }
      const fromImage = extractFromImage(cleanDf);
      if (!fromImage || fromImage.includes("<") || fromImage.includes(">")) {
        setError("請先在「基礎映像檔 (FROM)」或 Dockerfile 第一行填入實際要拉取的 Image 名稱（例如 ubuntu:22.04）");
        return;
      }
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
          remove_old_host_image: oldTagChanged ? removeOldHostImage : false,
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

  const isDfMode = sourceMode === "dockerfile";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-5">
      <div
        className={`w-full rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl flex flex-col overflow-hidden transition-all ${
          isDfMode ? "max-w-6xl max-h-[92vh] lg:h-[88vh]" : "max-w-2xl max-h-[92vh]"
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 shrink-0">
          <div>
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <FileCode2 className="w-5 h-5 text-indigo-400" />
              {isEditing ? `編輯映像檔模板：${editingTemplate?.name}` : "新增映像檔模板"}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              可選擇直接從 Docker Registry 拉取，或透過 Dockerfile 預先安裝套件後建置映像檔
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

        {/* Form Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm(true);
          }}
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div
            className={`flex-1 min-h-0 p-5 sm:p-6 ${
              isDfMode
                ? "grid grid-cols-1 lg:grid-cols-12 gap-6 overflow-y-auto lg:overflow-hidden"
                : "space-y-4 overflow-y-auto"
            }`}
          >
            {/* Left / Main Controls Column */}
            <div
              className={
                isDfMode
                  ? "lg:col-span-5 space-y-4 lg:overflow-y-auto lg:pr-1"
                  : "space-y-4"
              }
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    translate="no"
                    onClick={() => setSourceMode("registry")}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      sourceMode === "registry"
                        ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">從 Registry 拉取</div>
                      <div className="text-[11px] text-slate-400">直接使用現有 Image</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    translate="no"
                    onClick={() => setSourceMode("dockerfile")}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      sourceMode === "dockerfile"
                        ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <Hammer className="w-4 h-4 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">自訂 Dockerfile 建置</div>
                      <div className="text-[11px] text-slate-400">寫入專屬套件與環境</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">模板顯示名稱</label>
                  <input
                    type="text"
                    required
                    placeholder={
                      isDfMode ? "例如：User1 專用環境" : "例如：Python 3.12 開發環境"
                    }
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    {isDfMode ? "建置後產出的 Image Tag" : "Docker Image Tag"}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={isDfMode ? "例如：lab-custom/user1:1.0" : "例如：ubuntu:22.04"}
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
                  placeholder="選填，說明預裝的工具或適用專題"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              {oldTagChanged && editingTemplate?.is_pulled && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-2">
                  <div>
                    您已修改輸出 Image Tag（原為{" "}
                    <code className="font-mono text-amber-300">
                      {editingTemplate.docker_image}
                    </code>
                    ）。若未清理，原本的映像檔仍會留在工作站硬碟中。
                  </div>
                  <label
                    className={`flex items-start gap-2 ${
                      oldUsedBy.length > 0 ? "opacity-60 cursor-not-allowed" : "cursor-pointer"
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={oldUsedBy.length > 0}
                      checked={oldUsedBy.length === 0 && removeOldHostImage}
                      onChange={(e) => setRemoveOldHostImage(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong>同時從工作站伺服器刪除舊映像檔</strong>
                      {oldUsedBy.length > 0 && (
                        <span className="block text-[11px] text-rose-300 mt-0.5">
                          目前仍有容器（{oldUsedBy.join(", ")}）使用舊 Tag，無法自動刪除
                        </span>
                      )}
                    </span>
                  </label>
                </div>
              )}

              <div className="flex flex-wrap gap-4 text-xs sm:text-sm text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasSsh}
                    onChange={(e) => setHasSsh(e.target.checked)}
                  />
                  <span>支援 SSH</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasJupyter}
                    onChange={(e) => setHasJupyter(e.target.checked)}
                  />
                  <span>支援 JupyterLab</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasCodeserver}
                    onChange={(e) => setHasCodeserver(e.target.checked)}
                  />
                  <span>支援 Web VS Code</span>
                </label>
              </div>

              {isDfMode && (
                <>
                  {/* Explicit Base Image (FROM) Helper */}
                  <div className="rounded-xl border border-pink-500/25 bg-pink-500/5 p-3.5 space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-[#f472b6]">
                      <Layers className="w-3.5 h-3.5" />
                      基礎映像檔（即 Dockerfile 第一行 FROM 要拉取的 Image）
                    </label>
                    <input
                      type="text"
                      placeholder="請輸入基礎 Image 名稱，例如：ubuntu:22.04"
                      value={baseImageInputValue}
                      onChange={(e) => applyBaseImage(e.target.value)}
                      className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs font-mono text-slate-100 focus:outline-none focus:border-pink-400"
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">快速填入：</span>
                      {BASE_IMAGE_EXAMPLES.map((example) => (
                        <button
                          key={example}
                          type="button"
                          onClick={() => applyBaseImage(example)}
                          className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 hover:border-pink-400/60 text-[11px] font-mono text-slate-200 cursor-pointer"
                        >
                          {example}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Preset Templates */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                      切換起始範本結構
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {DOCKERFILE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyPreset(preset)}
                          className="px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-950/70 hover:border-indigo-500/60 text-[11px] text-slate-200 cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Snippets */}
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                      <PackagePlus className="w-3.5 h-3.5 text-sky-400" />
                      快速附加常用指令到末尾
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {DOCKERFILE_SNIPPETS.map((s) => (
                        <button
                          key={s.label}
                          type="button"
                          onClick={() => appendSnippet(s.code)}
                          className="px-2.5 py-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 hover:bg-indigo-500/20 text-[11px] text-indigo-300 cursor-pointer"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Right Pane: Full-height Syntax-Highlighted Dockerfile Editor */}
            {isDfMode && (
              <div className="lg:col-span-7 flex flex-col min-h-[380px] lg:min-h-0">
                <DockerfileEditor
                  value={dockerfileContent}
                  onChange={setDockerfileContent}
                  className="flex-1 min-h-0"
                />
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 flex flex-wrap justify-end gap-2 px-6 py-4 border-t border-slate-800/80 bg-slate-900/95">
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
                ) : isDfMode ? (
                  <Hammer className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
              </span>
              <span>
                {submittingMode === "prepare"
                  ? isDfMode
                    ? "儲存並啟動建置中..."
                    : "建立並拉取中..."
                  : isDfMode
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
