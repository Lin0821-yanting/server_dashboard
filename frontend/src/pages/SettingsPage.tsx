import React, { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Cpu,
  HardDrive,
  KeyRound,
  LayoutGrid,
  Mail,
  Maximize2,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Type,
  User as UserIcon,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import {
  FONT_SCALE_OPTIONS,
  FONT_STYLE_OPTIONS,
  LAYOUT_DENSITY_OPTIONS,
  LAYOUT_WIDTH_OPTIONS,
  useTheme,
  type FontStyle,
} from "../context/ThemeContext";

const FONT_PREVIEW_STACKS: Record<FontStyle, string> = {
  sans: '"Inter", "Noto Sans TC", system-ui, sans-serif',
  humanist: '"PingFang TC", "Microsoft JhengHei", "Segoe UI", sans-serif',
  serif: '"Noto Serif TC", "Source Han Serif TC", "PMingLiU", Georgia, serif',
  mono: '"JetBrains Mono", "Cascadia Code", Consolas, "Noto Sans TC", monospace',
};

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const {
    settings,
    themes,
    accents,
    currentTheme,
    currentAccent,
    updateAppearance,
    resetAppearance,
  } = useTheme();

  const [showPwForm, setShowPwForm] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  useEffect(() => {
    void refreshUser();
  }, []);

  if (!user) return null;

  const darkThemes = themes.filter((t) => t.isDark);
  const lightThemes = themes.filter((t) => !t.isDark);

  const storagePct =
    user.max_storage_gb > 0
      ? Math.min(100, (user.storage_used_gb / user.max_storage_gb) * 100)
      : 0;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    if (newPw !== confirmPw) {
      setPwError("兩次輸入的新密碼不一致");
      return;
    }
    setPwSaving(true);
    try {
      await api.changePassword(curPw, newPw);
      await refreshUser();
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
      setShowPwForm(false);
      setPwSuccess("登入密碼已更新完成");
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "密碼變更失敗");
    } finally {
      setPwSaving(false);
    }
  };

  const renderThemeGroup = (title: string, icon: React.ReactNode, list: typeof themes) => (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        {icon}
        <span>{title}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {list.map((option) => {
          const active = settings.theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => updateAppearance({ theme: option.id })}
              aria-pressed={active}
              className={`group rounded-xl border p-3 text-left transition-all cursor-pointer ${
                active
                  ? "border-indigo-500 bg-indigo-600/12 ring-2 ring-indigo-500/30"
                  : "border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-800/40"
              }`}
            >
              {/* Mini live swatch preview */}
              <div
                className="rounded-lg p-2.5 mb-2.5 border transition-transform group-hover:scale-[1.01]"
                style={{
                  backgroundColor: option.swatches.bg,
                  borderColor: option.swatches.border,
                }}
              >
                <div className="flex items-center gap-2">
                  <div
                    className="w-6 h-8 rounded border shrink-0"
                    style={{
                      backgroundColor: option.swatches.card,
                      borderColor: option.swatches.border,
                    }}
                  />
                  <div className="flex-1 space-y-1.5 min-w-0">
                    <div
                      className="h-2 w-3/4 rounded-full opacity-85"
                      style={{ backgroundColor: option.swatches.text }}
                    />
                    <div className="flex items-center gap-1.5">
                      <div
                        className="h-2.5 w-8 rounded-full"
                        style={{ backgroundColor: currentAccent.color }}
                      />
                      <div
                        className="h-2 w-1/2 rounded-full opacity-35"
                        style={{ backgroundColor: option.swatches.text }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-100">{option.name}</span>
                {active && (
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-indigo-600 text-white shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">{option.description}</p>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <UserIcon className="w-6 h-6 text-indigo-400" />
            帳號資料與外觀個人化設定
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            查看帳號資料與配額上限，並即時調整介面背景色彩、主強調色、排版尺寸與文字形式
          </p>
        </div>
        <button
          type="button"
          onClick={resetAppearance}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-900/70 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
          還原預設外觀
        </button>
      </div>

      {/* Section 1: Account Profile & Resource Quotas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Account Info Card */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 flex items-center justify-center text-lg font-bold shrink-0">
                {(user.display_name || user.username).slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-100 truncate">{user.display_name}</h3>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                      user.role === "admin"
                        ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                        : "bg-sky-500/15 text-sky-300 border-sky-500/30"
                    }`}
                  >
                    {user.role === "admin" && <Shield className="w-3 h-3" />}
                    {user.role === "admin" ? "系統管理者" : "一般使用者"}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 font-mono">@{user.username}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setPwError(null);
                setPwSuccess(null);
                setShowPwForm((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {showPwForm ? "收合密碼表單" : "修改登入密碼"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
              <div className="text-slate-400 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-500" />
                電子信箱
              </div>
              <div className="text-slate-100 font-medium mt-1 truncate">
                {user.email || "未設定"}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
              <div className="text-slate-400">帳號狀態與安全</div>
              <div className="mt-1 flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {user.is_active ? "已啟用" : "已停用"}
                </span>
                <span className="text-slate-500">·</span>
                <span className={user.must_change_password ? "text-amber-300" : "text-slate-300"}>
                  {user.must_change_password ? "建議立即改密" : "密碼已更新"}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-400">帳號建立時間</span>
              <span className="text-slate-200 font-mono">
                {user.created_at ? new Date(user.created_at).toLocaleString("zh-TW") : "—"}
              </span>
            </div>
          </div>

          {pwSuccess && (
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2 text-xs text-emerald-300">
              {pwSuccess}
            </div>
          )}

          {showPwForm && (
            <form
              onSubmit={handlePasswordSubmit}
              className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3"
            >
              {pwError && (
                <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
                  {pwError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="password"
                  required
                  placeholder="目前密碼"
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  placeholder="新密碼（至少 4 碼）"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  placeholder="再次確認新密碼"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPwForm(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
                >
                  {pwSaving ? "儲存中..." : "確認更新密碼"}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Quota Summary Card */}
        <section className="lg:col-span-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              個人可用運算與儲存配額
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                user.allow_gpu
                  ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                  : "bg-slate-800 text-slate-400 border-slate-700"
              }`}
            >
              {user.allow_gpu ? "已授權 RTX 4500 GPU" : "僅限 CPU 運算"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400">CPU 核心配額</div>
              <div className="text-lg font-bold text-slate-100 mt-1">
                {user.allocated_cpu_cores ?? 0}{" "}
                <span className="text-xs font-normal text-slate-400">
                  / {user.max_cpu_cores} Cores
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400">記憶體上限</div>
              <div className="text-lg font-bold text-slate-100 mt-1">
                {user.allocated_ram_gb ?? 0}{" "}
                <span className="text-xs font-normal text-slate-400">
                  / {user.max_ram_gb} GB
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-300 font-medium inline-flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
                個人工作區硬碟使用量
              </span>
              <span className="font-mono text-slate-200">
                {user.storage_used_gb.toFixed(2)} / {user.max_storage_gb} GB ({storagePct.toFixed(1)}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  storagePct >= 90
                    ? "bg-rose-500"
                    : storagePct >= 75
                    ? "bg-amber-500"
                    : "bg-indigo-500"
                }`}
                style={{ width: `${storagePct}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400">
              名下容器宣告配額合計：{user.allocated_storage_gb ?? 0} GB · 實際佔用依工作站 `/data` 磁碟統計
            </div>
          </div>
        </section>
      </div>

      {/* Section 2: 8 Background Themes + 6 Accent Colors */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <Palette className="w-4 h-4 text-indigo-400" />
              背景顏色與強調色系（{themes.length} × {accents.length} 種搭配）
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              目前套用：<strong className="text-slate-200">{currentTheme.name}</strong> +{" "}
              <strong className="text-slate-200">{currentAccent.name}</strong>
            </p>
          </div>

          {/* 6 Accent Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400 mr-1">主強調色：</span>
            {accents.map((acc) => {
              const active = settings.accent === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => updateAppearance({ accent: acc.id })}
                  title={acc.name}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "border-indigo-500 bg-indigo-600/15 text-indigo-300 ring-1 ring-indigo-500/40"
                      : "border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: acc.color }}
                  />
                  <span>{acc.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {renderThemeGroup("深色夜幕系列", <Moon className="w-3.5 h-3.5 text-indigo-400" />, darkThemes)}
        {renderThemeGroup("亮色護眼系列", <Sun className="w-3.5 h-3.5 text-amber-400" />, lightThemes)}
      </section>

      {/* Section 3: Layout Dimensions & Typography */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Layout Size & Density */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <Maximize2 className="w-4 h-4 text-indigo-400" />
            排版寬度與留白密度
          </h3>

          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5" />
              內容版面最大寬度
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {LAYOUT_WIDTH_OPTIONS.map((opt) => {
                const active = settings.layoutWidth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ layoutWidth: opt.id })}
                    aria-pressed={active}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{opt.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <LayoutGrid className="w-3.5 h-3.5" />
              導覽側欄與頁面留白密度
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {LAYOUT_DENSITY_OPTIONS.map((opt) => {
                const active = settings.layoutDensity === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ layoutDensity: opt.id })}
                    aria-pressed={active}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{opt.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Font Scale & Font Style */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6 space-y-5">
          <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <Type className="w-4 h-4 text-indigo-400" />
            文字大小與字體形式
          </h3>

          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-400">全域文字尺寸縮放</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {FONT_SCALE_OPTIONS.map((opt) => {
                const active = settings.fontScale === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ fontScale: opt.id })}
                    aria-pressed={active}
                    className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                      active
                        ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{opt.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-400">字體形式</div>
            <div className="grid grid-cols-2 gap-2.5">
              {FONT_STYLE_OPTIONS.map((opt) => {
                const active = settings.fontStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ fontStyle: opt.id })}
                    aria-pressed={active}
                    style={{ fontFamily: FONT_PREVIEW_STACKS[opt.id] }}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? "border-indigo-500 bg-indigo-600/15 text-indigo-300"
                        : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{opt.name}</span>
                      {active && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Typography Preview Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-400">
                <Sparkles className="w-3.5 h-3.5" />
                即時字體與配色預覽
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                GPU 運行正常
              </span>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">
              實驗室工作站 RTX PRO 4500 正在執行 PyTorch 分散式訓練，目前記憶體與儲存配額一切正常。
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
