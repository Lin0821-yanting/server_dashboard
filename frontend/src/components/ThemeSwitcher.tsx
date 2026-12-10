import { Check, Palette } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

interface ThemeSwitcherProps {
  variant?: "sidebar" | "compact";
  onSelect?: () => void;
}

export function ThemeSwitcher({ variant = "sidebar", onSelect }: ThemeSwitcherProps) {
  const { theme, setTheme, themes } = useTheme();

  if (variant === "compact") {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 shadow-sm backdrop-blur"
        role="group"
        aria-label="選擇介面背景主題"
      >
        <Palette className="w-3.5 h-3.5 text-slate-400 mr-0.5 shrink-0" />
        {themes.map((option) => {
          const active = theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setTheme(option.id);
                onSelect?.();
              }}
              title={`${option.name} — ${option.description}`}
              aria-label={`切換為${option.name}主題`}
              aria-pressed={active}
              className={`group flex items-center gap-1.5 rounded-full px-2 py-1 text-xs font-medium transition-all cursor-pointer ${
                active
                  ? "bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/60"
                  : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70"
              }`}
            >
              <span
                className="w-3 h-3 rounded-full border border-slate-600/70 shrink-0 shadow-inner"
                style={{
                  background: `linear-gradient(135deg, ${option.swatches.bg} 50%, ${option.swatches.card} 50%)`,
                }}
              />
              <span className="hidden sm:inline">{option.name}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="px-3 py-2.5 border-t border-slate-800/80">
      <div className="flex items-center justify-between mb-2 px-1">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          <Palette className="w-3.5 h-3.5 text-indigo-400" />
          介面色彩主題
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="選擇介面背景主題">
        {themes.map((option) => {
          const active = theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setTheme(option.id);
                onSelect?.();
              }}
              title={option.description}
              aria-pressed={active}
              className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs transition-all cursor-pointer ${
                active
                  ? "border-indigo-500/60 bg-indigo-600/15 text-indigo-300 font-semibold shadow-sm"
                  : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60"
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded-full border border-slate-500/50 shrink-0 relative overflow-hidden"
                  style={{
                    background: `linear-gradient(135deg, ${option.swatches.bg} 55%, ${option.swatches.accent} 55%)`,
                  }}
                />
                <span className="truncate">{option.name}</span>
              </span>
              {active && <Check className="w-3 h-3 text-indigo-400 shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
