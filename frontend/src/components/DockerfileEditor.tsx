import React, { useMemo, useRef } from "react";

interface DockerfileEditorProps {
  value: string;
  onChange: (next: string) => void;
  className?: string;
}

const KEYWORD_STYLES: Record<string, string> = {
  FROM: "text-[#f472b6] font-bold",
  AS: "text-[#f472b6] font-bold",
  RUN: "text-[#38bdf8] font-bold",
  CMD: "text-[#38bdf8] font-bold",
  ENTRYPOINT: "text-[#38bdf8] font-bold",
  ENV: "text-[#fbbf24] font-bold",
  ARG: "text-[#fbbf24] font-bold",
  WORKDIR: "text-[#fbbf24] font-bold",
  EXPOSE: "text-[#fbbf24] font-bold",
  COPY: "text-[#fbbf24] font-bold",
  ADD: "text-[#fbbf24] font-bold",
  LABEL: "text-[#fbbf24] font-bold",
  USER: "text-[#fbbf24] font-bold",
  VOLUME: "text-[#fbbf24] font-bold",
  SHELL: "text-[#fbbf24] font-bold",
  HEALTHCHECK: "text-[#fbbf24] font-bold",
};

const ARG_TOKEN_RE =
  /(<[^>\n]+>|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|&&|\|\||\\$|(?<=\s|^)--?[a-zA-Z0-9][a-zA-Z0-9_-]*|[A-Za-z_][A-Za-z0-9_]*=)/g;

function renderHighlightedArgs(text: string, isEnvLike: boolean): React.ReactNode {
  if (!text) return null;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  ARG_TOKEN_RE.lastIndex = 0;

  while ((match = ARG_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <span key={`p-${lastIndex}`} className="text-[#e2e8f0]">
          {text.slice(lastIndex, match.index)}
        </span>
      );
    }
    const token = match[0];
    let cls = "text-[#e2e8f0]";
    if (token.startsWith("<") && token.endsWith(">")) {
      cls = "text-[#fda4af] bg-[#f43f5e]/20 rounded px-0.5 font-semibold";
    } else if (token.startsWith('"') || token.startsWith("'")) {
      cls = "text-[#6ee7b7]";
    } else if (token === "&&" || token === "||" || token === "\\") {
      cls = "text-[#c084fc] font-semibold";
    } else if (token.startsWith("-")) {
      cls = "text-[#a5b4fc]";
    } else if (token.endsWith("=")) {
      cls = isEnvLike ? "text-[#5eead4] font-medium" : "text-[#e2e8f0]";
    }
    parts.push(
      <span key={`t-${match.index}`} className={cls}>
        {token}
      </span>
    );
    lastIndex = ARG_TOKEN_RE.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(
      <span key={`tail-${lastIndex}`} className="text-[#e2e8f0]">
        {text.slice(lastIndex)}
      </span>
    );
  }
  return parts;
}

function renderDockerfileLine(line: string, idx: number): React.ReactNode {
  if (!line) {
    return <span key={idx}>{" "}</span>;
  }

  if (/^\s*#/.test(line)) {
    const isBanner = /^\s*#\s*(===|▼|---)/.test(line);
    return (
      <span key={idx} className={isBanner ? "text-[#93c5fd] font-medium" : "text-[#7c8ea6] italic"}>
        {line}
      </span>
    );
  }

  const match = /^(\s*)([A-Za-z]+)(.*)$/.exec(line);
  if (match) {
    const [, indent, word, rest] = match;
    const upper = word.toUpperCase();
    const kwClass = KEYWORD_STYLES[upper];
    if (kwClass) {
      const isEnvLike = upper === "ENV" || upper === "ARG" || upper === "LABEL";
      return (
        <span key={idx}>
          {indent}
          <span className={kwClass}>{word}</span>
          {renderHighlightedArgs(rest, isEnvLike)}
        </span>
      );
    }
  }

  return <span key={idx}>{renderHighlightedArgs(line, false)}</span>;
}

export function DockerfileEditor({ value, onChange, className = "" }: DockerfileEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const lines = useMemo(() => value.split("\n"), [value]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (preRef.current) {
      preRef.current.scrollTop = ta.scrollTop;
      preRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChange(next);
      window.requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  return (
    <div
      translate="no"
      className={`rounded-xl border border-slate-700/90 bg-[#0d1117] flex flex-col overflow-hidden ${className}`}
    >
      {/* Legend header */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-slate-800 bg-[#131922] text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono font-semibold text-slate-200">Dockerfile</span>
          <span className="inline-flex items-center gap-1 text-[#f472b6]">
            <span className="w-2 h-2 rounded-full bg-[#f472b6]" />
            FROM 基底映像檔
          </span>
          <span className="inline-flex items-center gap-1 text-[#38bdf8]">
            <span className="w-2 h-2 rounded-full bg-[#38bdf8]" />
            RUN 安裝指令
          </span>
          <span className="inline-flex items-center gap-1 text-[#fbbf24]">
            <span className="w-2 h-2 rounded-full bg-[#fbbf24]" />
            ENV / WORKDIR / EXPOSE
          </span>
          <span className="inline-flex items-center gap-1 text-[#7c8ea6]">
            <span className="w-2 h-2 rounded-full bg-[#7c8ea6]" />
            # 註解說明
          </span>
        </div>
        <span className="font-mono text-slate-400">{lines.length} 行 · Tab 縮排</span>
      </div>

      {/* Editor body: line gutter + aligned highlight pre + transparent textarea */}
      <div className="relative flex-1 min-h-[360px] flex overflow-hidden">
        {/* Line numbers */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 shrink-0 py-3 pr-2.5 pl-1.5 text-right font-mono text-xs leading-6 text-slate-500 bg-[#0a0e14] border-r border-slate-800/90 select-none overflow-hidden"
        >
          {lines.map((_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>

        {/* Code area */}
        <div className="relative flex-1 min-w-0 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 p-3 font-mono text-xs leading-6 whitespace-pre overflow-hidden"
            style={{ fontVariantLigatures: "none", tabSize: 2 }}
          >
            {lines.map((line, idx) => (
              <div key={idx}>{renderDockerfileLine(line, idx)}</div>
            ))}
          </pre>

          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onScroll={syncScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            className="relative z-10 w-full h-full min-h-[360px] resize-none border-0 bg-transparent p-3 font-mono text-xs leading-6 text-transparent caret-white selection:bg-indigo-500/35 focus:outline-none overflow-auto whitespace-pre"
            style={{ fontVariantLigatures: "none", tabSize: 2 }}
          />
        </div>
      </div>
    </div>
  );
}
