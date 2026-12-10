import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export type ThemeId = "slate-dark" | "midnight" | "daylight" | "warm-paper";

export interface ThemeOption {
  id: ThemeId;
  name: string;
  description: string;
  isDark: boolean;
  swatches: {
    bg: string;
    card: string;
    accent: string;
  };
}

export const THEME_STORAGE_KEY = "labws_theme";
export const DEFAULT_THEME: ThemeId = "slate-dark";

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: "slate-dark",
    name: "極夜深藍",
    description: "沉穩科技深藍底色，長時間監控不刺眼",
    isDark: true,
    swatches: {
      bg: "#020617",
      card: "#0f172a",
      accent: "#6366f1",
    },
  },
  {
    id: "midnight",
    name: "純淨極黑",
    description: "高對比石墨極黑，聚焦數據與終端文字",
    isDark: true,
    swatches: {
      bg: "#090a0f",
      card: "#14161f",
      accent: "#38bdf8",
    },
  },
  {
    id: "daylight",
    name: "明亮晨光",
    description: "清爽亮白專業介面，白天開會展示首選",
    isDark: false,
    swatches: {
      bg: "#f1f5f9",
      card: "#ffffff",
      accent: "#4f46e5",
    },
  },
  {
    id: "warm-paper",
    name: "護眼暖紙",
    description: "柔和米白暖調紙感，降低藍光視覺疲勞",
    isDark: false,
    swatches: {
      bg: "#f5f0e6",
      card: "#fcfaf5",
      accent: "#d97706",
    },
  },
];

const VALID_THEMES = new Set<ThemeId>(THEME_OPTIONS.map((t) => t.id));

export function readStoredTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && VALID_THEMES.has(raw as ThemeId)) {
      return raw as ThemeId;
    }
  } catch {
    // Ignore storage access failures in restricted contexts
  }
  return DEFAULT_THEME;
}

export function applyThemeToDocument(theme: ThemeId) {
  const option = THEME_OPTIONS.find((t) => t.id === theme) ?? THEME_OPTIONS[0];
  document.documentElement.setAttribute("data-theme", option.id);
  document.documentElement.style.colorScheme = option.isDark ? "dark" : "light";
}

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  currentTheme: ThemeOption;
  themes: ThemeOption[];
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => readStoredTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write failures
    }
  }, [theme]);

  const setTheme = (next: ThemeId) => {
    if (VALID_THEMES.has(next)) {
      setThemeState(next);
    }
  };

  const currentTheme = useMemo(
    () => THEME_OPTIONS.find((t) => t.id === theme) ?? THEME_OPTIONS[0],
    [theme]
  );

  return (
    <ThemeContext.Provider value={{ theme, setTheme, currentTheme, themes: THEME_OPTIONS }}>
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
