import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Pause, Play, RefreshCw, Search, X } from "lucide-react";
import { api, createContainerLogsWebSocket, getStoredToken } from "../api/client";
import type { ContainerItem } from "../types";
import { copyToClipboard } from "../utils/clipboard";

interface ContainerLogsModalProps {
  container: ContainerItem;
  onClose: () => void;
}

export function ContainerLogsModal({ container, onClose }: ContainerLogsModalProps) {
  const [lines, setLines] = useState<string[]>([]);
  const [streaming, setStreaming] = useState(true);
  const [connected, setConnected] = useState(false);
  const [autoScroll, setAutoScroll] = useState(true);
  const [filterText, setFilterText] = useState("");
  const [copied, setCopied] = useState(false);
  const preRef = useRef<HTMLPreElement | null>(null);

  const loadSnapshot = async () => {
    try {
      const res = await api.getContainerLogs(container.id);
      setLines(res.logs ? res.logs.split(/\r?\n/) : []);
    } catch (err) {
      setLines([`[無法載入日誌] ${err instanceof Error ? err.message : String(err)}`]);
    }
  };

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    if (!streaming || !token) {
      void api
        .getContainerLogs(container.id)
        .then((res) => {
          if (active) setLines(res.logs ? res.logs.split(/\r?\n/) : []);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }

    setLines([]);
    const ws = createContainerLogsWebSocket(
      container.id,
      token,
      (mode, chunk) => {
        if (!active) return;
        setLines((prev) => {
          const next = mode === "snapshot" ? chunk : [...prev, ...chunk];
          return next.slice(-600);
        });
      },
      (isOpen) => {
        if (active) setConnected(isOpen);
      }
    );

    return () => {
      active = false;
      setConnected(false);
      ws.close();
    };
  }, [container.id, streaming]);

  useEffect(() => {
    if (autoScroll && preRef.current) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  }, [lines, autoScroll]);

  const filteredLines = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return lines;
    return lines.filter((line) => line.toLowerCase().includes(q));
  }, [lines, filterText]);

  const handleCopyAll = async () => {
    const ok = await copyToClipboard(filteredLines.join("\n"));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-4xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-semibold text-slate-100">
              容器日誌：{container.name}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full border ${
                streaming && connected
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : streaming
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  : "bg-slate-800 text-slate-400 border-slate-700"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  streaming && connected ? "bg-emerald-400 animate-pulse" : "bg-slate-400"
                }`}
              />
              {streaming && connected ? "即時串流中" : streaming ? "連線中..." : "已暫停"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="過濾關鍵字..."
                className="rounded-lg bg-slate-950 border border-slate-700 pl-8 pr-2.5 py-1 text-xs text-slate-200 w-36 sm:w-44"
              />
            </div>

            <button
              type="button"
              onClick={() => setStreaming((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              {streaming ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {streaming ? "暫停" : "恢復串流"}
            </button>

            <button
              type="button"
              onClick={() => void loadSnapshot()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              重抓
            </button>

            <button
              type="button"
              translate="no"
              onClick={() => void handleCopyAll()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "已複製" : "複製"}</span>
            </button>

            <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer pl-1">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
              />
              自動捲動
            </label>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white cursor-pointer pl-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <pre
          ref={preRef}
          className="p-5 text-xs font-mono text-emerald-300 bg-slate-950 overflow-auto flex-1 whitespace-pre-wrap leading-relaxed"
        >
          {filteredLines.length > 0 ? filteredLines.join("\n") : "（目前尚無符合條件的日誌輸出）"}
        </pre>
      </div>
    </div>
  );
}
