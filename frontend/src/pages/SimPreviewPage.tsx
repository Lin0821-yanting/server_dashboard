import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Code2,
  FolderOpen,
  Play,
  Terminal,
} from "lucide-react";
import { api } from "../api/client";
import type { ContainerItem } from "../types";

export function SimPreviewPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const tool = searchParams.get("tool") === "codeserver" ? "codeserver" : "jupyter";

  const [container, setContainer] = useState<ContainerItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<string>(
    "點擊上方指令按鈕，於模擬環境中預覽容器執行結果..."
  );

  useEffect(() => {
    if (!id) return;
    void api
      .getContainer(Number(id))
      .then(setContainer)
      .catch((err) => setError(err instanceof Error ? err.message : "無法載入容器資訊"));
  }, [id]);

  if (error) {
    return (
      <div className="space-y-4">
        <Link
          to="/environments"
          className="inline-flex items-center gap-1.5 text-sm text-indigo-300 hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的開發環境
        </Link>
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 p-4 text-rose-300">
          {error}
        </div>
      </div>
    );
  }

  if (!container) {
    return <div className="text-slate-400 py-10 text-center">載入模擬環境中...</div>;
  }

  const runSimulatedCmd = (cmd: string) => {
    if (cmd === "nvidia-smi") {
      if (container.gpu_mode === "none") {
        setOutput(
          "$ nvidia-smi\nNVIDIA-SMI has failed because this container has gpu_mode='none' (CPU-only)."
        );
      } else {
        setOutput(
          `$ nvidia-smi\n` +
            `+-----------------------------------------------------------------------------+\n` +
            `| NVIDIA-SMI 550.90.07    Driver Version: 550.90.07    CUDA Version: 12.4     |\n` +
            `| GPU  Name                 Persistence-M | Bus-Id        Disp.A | Volatile ECC |\n` +
            `|   0  NVIDIA RTX 4500 Ada     Off        | 00000000:01:00.0 Off |          Off |\n` +
            `| 30%   46C    P2    68W / 210W |   4200MiB / 24576MiB |      42%      Default |\n` +
            `+-----------------------------------------------------------------------------+\n` +
            `[Mode: ${container.gpu_mode}] Container: ${container.name}`
        );
      }
      return;
    }

    if (cmd === "torch") {
      const hasGpu = container.gpu_mode !== "none";
      setOutput(
        `$ python3 -c "import torch; print('cuda:', torch.cuda.is_available(), 'cpus:', ${container.cpu_limit})"\n` +
          `cuda: ${hasGpu ? "True (NVIDIA RTX 4500 Ada Generation)" : "False (CPU-only)"} cpus: ${container.cpu_limit}`
      );
      return;
    }

    setOutput(
      `$ ls -la /workspace ${container.mount_datasets ? "/datasets" : ""}\n` +
        `/workspace -> ${container.connections.workspace_path} (讀寫)\n` +
        (container.mount_datasets
          ? `/datasets  -> ${container.connections.datasets_path} (唯讀共用資料集)\n`
          : "") +
        `train.py   notebooks/   checkpoints/`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/environments"
          className="inline-flex items-center gap-1.5 text-sm text-indigo-300 hover:text-indigo-200"
        >
          <ArrowLeft className="w-4 h-4" />
          返回我的開發環境
        </Link>
        <span className="px-3 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
          模擬預覽模式（非真實 Docker 容器）
        </span>
      </div>

      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3 text-xs text-amber-200">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
        <div className="space-y-1">
          <p className="font-semibold">為什麼剛才直接開 Port 會無法連線？</p>
          <p>
            您目前在筆電上以「模擬模式」執行（本機未啟動 Docker Engine），因此 Port{" "}
            <code className="font-mono bg-slate-900 px-1 rounded">
              {tool === "jupyter" ? container.jupyter_port : container.codeserver_port}
            </code>{" "}
            上不會真的有容器內的 JupyterLab / code-server 在監聽。部署到 Ubuntu 工作站（Real Docker Mode）後，後端會自動在容器內啟動真實服務，點擊即可直連：
          </p>
          <p className="font-mono text-amber-100 break-all">
            {tool === "jupyter"
              ? container.connections.jupyter_url
              : container.connections.codeserver_url}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            {tool === "jupyter" ? (
              <Terminal className="w-4 h-4 text-amber-400" />
            ) : (
              <Code2 className="w-4 h-4 text-indigo-400" />
            )}
            <span className="font-semibold text-sm text-slate-100">
              {tool === "jupyter" ? "JupyterLab 模擬工作區" : "Web VS Code 模擬工作區"} —{" "}
              {container.name}
            </span>
          </div>
          <span className="text-xs font-mono text-slate-400">{container.docker_image}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4">
          <div className="p-4 border-b lg:border-b-0 lg:border-r border-slate-800 space-y-3 text-xs">
            <div className="font-semibold text-slate-300 flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
              掛載與資源配置
            </div>
            <div className="space-y-1.5 text-slate-400">
              <div>CPU：{container.cpu_limit} Cores</div>
              <div>RAM：{container.ram_limit_gb} GB</div>
              <div>SHM：{container.shm_size_gb} GB</div>
              <div>GPU 模式：{container.gpu_mode}</div>
              <div>Jupyter Token：{container.connections.jupyter_token}</div>
            </div>
          </div>

          <div className="lg:col-span-3 p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => runSimulatedCmd("nvidia-smi")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-600/30 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                執行 nvidia-smi
              </button>
              <button
                onClick={() => runSimulatedCmd("torch")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                檢查 PyTorch CUDA
              </button>
              <button
                onClick={() => runSimulatedCmd("ls")}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                檢視掛載目錄
              </button>
            </div>

            <pre className="rounded-lg bg-slate-950 border border-slate-800 p-4 text-xs font-mono text-emerald-300 whitespace-pre-wrap min-h-[180px]">
              {output}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
