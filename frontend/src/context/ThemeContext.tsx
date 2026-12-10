import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type ThemeId =
  | "slate-dark"
  | "midnight"
  | "forest-night"
  | "nordic-slate"
  | "daylight"
  | "warm-paper"
  | "mint-breeze"
  | "lavender-mist";

export type AccentId = "indigo" | "sky" | "emerald" | "violet" | "amber" | "rose";
export type FontScale = "sm" | "md" | "lg" | "xl";
export type FontStyle = "sans" | "humanist" | "serif" | "mono";
export type LayoutWidth = "compact" | "standard" | "wide" | "full";
export type LayoutDensity = "compact" | "comfortable" | "spacious";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  swatches: {
    bg: string;
    card: string;
    border: string;
    text: string;
  };
}

export interface AccentOption {
  id: AccentId;
  name: string;
  color: string;
}

export interface OptionMeta<T extends string> {
  id: T;
  name: string;
  hint: string;
}

export interface AppearanceSettings {
  theme: ThemeId;
  accent: AccentId;
  fontScale: FontScale;
  fontStyle: FontStyle;
  layoutWidth: LayoutWidth;
  layoutDensity: LayoutDensity;
}

export const APPEARANCE_STORAGE_KEY = "labws_appearance";
export const LEGACY_THEME_STORAGE_KEY = "labws_theme";

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  theme: "slate-dark",
  accent: "indigo",
  fontScale: "md",
  fontStyle: "sans",
  layoutWidth: "standard",
  layoutDensity: "comfortable",
};

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: "slate-dark",
    name: "極夜深藍",
    description: "沉穩科技深藍底色，長時間監控不刺眼",
    isDark: true,
    swatches: { bg: "#040814", card: "#0c1324", border: "#1b253c", text: "#f1f5f9" },
  },
  {
    id: "midnight",
    name: "純淨極黑",
    description: "高對比石墨極黑，聚焦數據與終端文字",
    isDark: true,
    swatches: { bg: "#07080b", card: "#12141a", border: "#22252d", text: "#f4f4f5" },
  },
  {
    id: "forest-night",
    name: "森林暗夜",
    description: "沉靜深墨綠調，柔和減壓的深色護眼風格",
    isDark: true,
    swatches: { bg: "#04100d", card: "#0a1c17", border: "#17332b", text: "#ecfdf5" },
  },
  {
    id: "nordic-slate",
    name: "北歐灰藍",
    description: "Nord 低反差藍灰夜色，避免純黑高對比疲勞",
    isDark: true,
    swatches: { bg: "#141923", card: "#1e2533", border: "#303a4f", text: "#eceff4" },
  },
  {
    id: "daylight",
    name: "明亮晨光",
    description: "清爽亮白專業介面，白天或展示簡報首選",
    isDark: false,
    swatches: { bg: "#f1f5f9", card: "#ffffff", border: "#dce4ef", text: "#0f172a" },
  },
  {
    id: "warm-paper",
    name: "護眼暖紙",
    description: "柔和米白暖調紙感，降低藍光視覺疲勞",
    isDark: false,
    swatches: { bg: "#f3ede0", card: "#fcfaf4", border: "#e5dcc9", text: "#1c1917" },
  },
  {
    id: "mint-breeze",
    name: "清新薄荷",
    description: "淡雅鼠尾草青白底，通透明快的實驗室晨風感",
    isDark: false,
    swatches: { bg: "#eaf3ef", card: "#f8fcfa", border: "#cfe2d9", text: "#0f241d" },
  },
  {
    id: "lavender-mist",
    name: "霧紫晨曦",
    description: "柔和高雅淺紫灰調，溫潤細膩的設計工作感",
    isDark: false,
    swatches: { bg: "#f0eef8", card: "#fbfaff", border: "#ddd8ee", text: "#1e1b2e" },
  },
];

export const ACCENT_OPTIONS: AccentOption[] = [
  { id: "indigo", name: "科技靛藍", color: "#6366f1" },
  { id: "sky", name: "晴空湛藍", color: "#0ea5e9" },
  { id: "emerald", name: "翡翠青綠", color: "#10b981" },
  { id: "violet", name: "霓虹紫韻", color: "#8b5cf6" },
  { id: "amber", name: "琥珀暖金", color: "#d97706" },
  { id: "rose", name: "珊瑚莓紅", color: "#f43f5e" },
];

export const FONT_SCALE_OPTIONS: OptionMeta<FontScale>[] = [
  { id: "sm", name: "精巧小字", hint: "14px · 容納更多資訊" },
  { id: "md", name: "標準閱讀", hint: "16px · 預設舒適比例" },
  { id: "lg", name: "舒適放大", hint: "17.5px · 減輕眼睛負擔" },
  { id: "xl", name: "大字護眼", hint: "19px · 高可視清晰度" },
];

export const FONT_STYLE_OPTIONS: OptionMeta<FontStyle>[] = [
  { id: "sans", name: "現代無襯線", hint: "Inter + Noto Sans TC，俐落清晰" },
  { id: "humanist", name: "柔和黑體", hint: "微軟正黑 / PingFang，溫潤易讀" },
  { id: "serif", name: "典雅襯線", hint: "Noto Serif TC / 明體，書卷質感" },
  { id: "mono", name: "工程等寬", hint: "JetBrains Mono / Consolas，終端極客風" },
];

export const LAYOUT_WIDTH_OPTIONS: OptionMeta<LayoutWidth>[] = [
  { id: "compact", name: "集中窄版", hint: "最大寬度 1024px" },
  { id: "standard", name: "標準寬度", hint: "最大寬度 1280px（預設）" },
  { id: "wide", name: "寬螢幕展開", hint: "最大寬度 1560px" },
  { id: "full", name: "全寬滿版", hint: "填滿可用視野寬度" },
];

export const LAYOUT_DENSITY_OPTIONS: OptionMeta<LayoutDensity>[] = [
  { id: "compact", name: "精簡緊湊", hint: "較窄側欄與精簡頁距" },
  { id: "comfortable", name: "標準平衡", hint: "預設留白與側欄寬度" },
  { id: "spacious", name: "寬敞舒展", hint: "加寬側欄與更充裕呼吸留白" },
];

const VALID_THEMES = new Set<ThemeId>(THEME_OPTIONS.map((t) => t.id));
const VALID_ACCENTS = new Set<AccentId>(ACCENT_OPTIONS.map((a) => a.id));
const VALID_SCALES = new Set<FontScale>(FONT_SCALE_OPTIONS.map((s) => s.id));
const VALID_STYLES = new Set<FontStyle>(FONT_STYLE_OPTIONS.map((s) => s.id));
const VALID_WIDTHS = new Set<LayoutWidth>(LAYOUT_WIDTH_OPTIONS.map((w) => w.id));
const VALID_DENSITIES = new Set<LayoutDensity>(LAYOUT_DENSITY_OPTIONS.map((d) => d.id));

export function readStoredAppearance(): AppearanceSettings {
  const result: AppearanceSettings = { ...DEFAULT_APPEARANCE };
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
      if (parsed.theme && VALID_THEMES.has(parsed.theme)) result.theme = parsed.theme;
      if (parsed.accent && VALID_ACCENTS.has(parsed.accent)) result.accent = parsed.accent;
      if (parsed.fontScale && VALID_SCALES.has(parsed.fontScale)) result.fontScale = parsed.fontScale;
      if (parsed.fontStyle && VALID_STYLES.has(parsed.fontStyle)) result.fontStyle = parsed.fontStyle;
      if (parsed.layoutWidth && VALID_WIDTHS.has(parsed.layoutWidth)) result.layoutWidth = parsed.layoutWidth;
      if (parsed.layoutDensity && VALID_DENSITIES.has(parsed.layoutDensity)) {
        result.layoutDensity = parsed.layoutDensity;
      }
      return result;
    }
    const legacy = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY) as ThemeId | null;
    if (legacy && VALID_THEMES.has(legacy)) {
      result.theme = legacy;
    }
  } catch {
    // Ignore invalid JSON or restricted storage
  }
  return result;
}

export function applyAppearanceToDocument(settings: AppearanceSettings) {
  const themeMeta = THEME_OPTIONS.find((t) => t.id === settings.theme) ?? THEME_OPTIONS[0];
  const root = document.documentElement;
  root.setAttribute("data-theme", themeMeta.id);
  root.setAttribute("data-scheme", themeMeta.isDark ? "dark" : "light");
  root.setAttribute("data-accent", settings.accent);
  root.setAttribute("data-font-scale", settings.fontScale);
  root.setAttribute("data-font-style", settings.fontStyle);
  root.setAttribute("data-layout-width", settings.layoutWidth);
  root.setAttribute("data-layout-density", settings.layoutDensity);
  root.style.colorScheme = themeMeta.isDark ? "dark" : "light";
}

interface ThemeContextValue {
  settings: AppearanceSettings;
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  updateAppearance: (patch: Partial<AppearanceSettings>) => void;
  resetAppearance: () => void;
  currentTheme: ThemeOption;
  currentAccent: AccentOption;
  themes: ThemeOption[];
  accents: AccentOption[];
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(() => readStoredAppearance());

  useEffect(() => {
    applyAppearanceToDocument(settings);
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings));
      window.localStorage.setItem(LEGACY_THEME_STORAGE_KEY, settings.theme);
    } catch {
      // Ignore storage write failures
    }
  }, [settings]);

  const updateAppearance = (patch: Partial<AppearanceSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
    }));
  };

  const setTheme = (theme: ThemeId) => {
    if (VALID_THEMES.has(theme)) {
      updateAppearance({ theme });
    }
  };

  const resetAppearance = () => {
    setSettings({ ...DEFAULT_APPEARANCE });
  };

  const currentTheme = useMemo(
    () => THEME_OPTIONS.find((t) => t.id === settings.theme) ?? THEME_OPTIONS[0],
    [settings.theme]
  );

  const currentAccent = useMemo(
    () => ACCENT_OPTIONS.find((a) => a.id === settings.accent) ?? ACCENT_OPTIONS[0],
    [settings.accent]
  );

  return (
    <ThemeContext.Provider
      value={{
        settings,
        theme: settings.theme,
        setTheme,
        updateAppearance,
        resetAppearance,
        currentTheme,
        currentAccent,
        themes: THEME_OPTIONS,
        accents: ACCENT_OPTIONS,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
