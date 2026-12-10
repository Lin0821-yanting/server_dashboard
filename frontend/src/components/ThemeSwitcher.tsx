import { useState, useRef, useEffect } from "react";
import { Check, ChevronDown, Palette } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

interface ThemeSwitcherProps {
  variant?: "compact" | "popover";
  onSelect?: () => void;
}

export function ThemeSwitcher({ variant = "popover", onSelect }: ThemeSwitcherProps) {
  const { theme, setTheme, currentTheme, themes } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  if (variant === "compact") {
    return (
      <div ref={containerRef} className="relative inline-block">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500/50 shadow-sm backdrop-blur transition-colors cursor-pointer"
          aria-expanded={open}
          aria-label="選擇背景主題色彩"
        >
          <Palette className="w-3.5 h-3.5 text-indigo-400" />
          <span
            className="w-3 h-3 rounded-full border border-slate-500/50 shrink-0"
            style={{
              background: `linear-gradient(135deg, ${currentTheme.swatches.bg} 55%, ${currentTheme.swatches.card} 55%)`,
            }}
          />
          <span>{currentTheme.name}</span>
          <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>

        {open && (
          <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-800 bg-slate-900/95 backdrop-blur-md p-2.5 shadow-2xl z-50">
            <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              背景主題配色（{themes.length} 款）
            </div>
            <div className="grid grid-cols-2 gap-1.5 mt-1">
              {themes.map((option) => {
                const active = theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setTheme(option.id);
                      setOpen(false);
                      onSelect?.();
                    }}
                    className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-all cursor-pointer ${
                      active
                        ? "border-indigo-500/60 bg-indigo-600/15 text-indigo-300 font-semibold"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-500/60 shrink-0"
                        style={{
                          background: `linear-gradient(135deg, ${option.swatches.bg} 55%, ${option.swatches.card} 55%)`,
                        }}
                      />
                      <span className="truncate">{option.name}</span>
                    </span>
                    {active && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
}
