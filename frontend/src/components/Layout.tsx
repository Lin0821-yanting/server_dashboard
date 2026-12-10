import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Box,
  Cpu,
  HardDrive,
  KeyRound,
  LogOut,
  Menu,
  ScrollText,
  Server,
  Shield,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { user, logout, refreshUser } = useAuth();
  const { currentTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showPwModal, setShowPwModal] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPw !== confirmPw) {
      setPwError("兩次輸入的新密碼不一致");
      return;
    }
    setPwSaving(true);
    try {
      await api.changePassword(curPw, newPw);
      await refreshUser();
      setShowPwModal(false);
      setCurPw("");
      setNewPw("");
      setConfirmPw("");
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "密碼變更失敗");
    } finally {
      setPwSaving(false);
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? "bg-indigo-600/20 text-indigo-300 border border-indigo-500/30"
        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70"
    }`;

  const closeMobile = () => setMobileMenuOpen(false);

  const renderSidebarBody = (onNavigate?: () => void) => (
    <>
      <div className="shrink-0 p-5 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-400">
            <Server className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-sm tracking-wide text-slate-100">
              LabWorkstation
            </h1>
            <p className="text-xs text-slate-400">i7-14700 · RTX 4500</p>
          </div>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="關閉選單"
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          工作站與開發環境
        </div>
        <NavLink to="/" end className={navLinkClass} onClick={onNavigate}>
          <Activity className="w-4 h-4" />
          即時狀態儀表板
        </NavLink>
        <NavLink to="/environments" className={navLinkClass} onClick={onNavigate}>
          <Box className="w-4 h-4" />
          我的開發環境
        </NavLink>

        {user?.role === "admin" && (
          <>
            <div className="pt-4 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              管理者控制台
            </div>
            <NavLink to="/admin/containers" className={navLinkClass} onClick={onNavigate}>
              <Cpu className="w-4 h-4" />
              容器與資源分配
            </NavLink>
            <NavLink to="/admin/users" className={navLinkClass} onClick={onNavigate}>
              <Users className="w-4 h-4" />
              使用者與配額管理
            </NavLink>
            <NavLink to="/admin/images" className={navLinkClass} onClick={onNavigate}>
              <HardDrive className="w-4 h-4" />
              映像檔模板管理
            </NavLink>
            <NavLink to="/admin/audit" className={navLinkClass} onClick={onNavigate}>
              <ScrollText className="w-4 h-4" />
              系統稽核日誌
            </NavLink>
          </>
        )}
      </nav>

      <div className="shrink-0 p-3.5 border-t border-slate-800/80 bg-slate-900/40 space-y-2">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className={({ isActive }) =>
            `block rounded-xl border p-2.5 transition-all ${
              isActive
                ? "border-indigo-500/60 bg-indigo-600/15 ring-1 ring-indigo-500/30"
                : "border-slate-800/80 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-800/50"
            }`
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/35 text-indigo-300 flex items-center justify-center text-xs font-bold shrink-0">
                {(user?.display_name || user?.username || "?").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-slate-100 truncate">
                  {user?.display_name}
                </div>
                <div className="text-xs text-slate-400 truncate">@{user?.username}</div>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
                user?.role === "admin"
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                  : "bg-sky-500/15 text-sky-300 border border-sky-500/30"
              }`}
            >
              {user?.role === "admin" && <Shield className="w-3 h-3" />}
              {user?.role === "admin" ? "管理者" : "使用者"}
            </span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-800/70 flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 truncate">
              <span
                className="w-2.5 h-2.5 rounded-full border border-slate-500/60 shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${currentTheme.swatches.bg} 55%, ${currentTheme.swatches.card} 55%)`,
                }}
              />
              帳號資料・配色與排版
            </span>
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          </div>
        </NavLink>

        <button
          onClick={() => {
            onNavigate?.();
            logout();
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          登出系統
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex text-slate-100">
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden md:flex app-sidebar-desktop shrink-0 sticky top-0 h-screen border-r border-slate-800/80 bg-slate-900/75 backdrop-blur-md flex-col">
        {renderSidebarBody()}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={closeMobile}
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-slate-900 border-r border-slate-800 flex flex-col shadow-2xl">
            {renderSidebarBody(closeMobile)}
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Top Navbar */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800/80 bg-slate-900/85 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="開啟導覽選單"
            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span className="text-xs font-medium">選單</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <Server className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="text-sm font-bold text-slate-100 truncate">LabWorkstation</span>
          </div>

          <NavLink
            to="/settings"
            className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-indigo-300 truncate max-w-[110px]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate">@{user?.username}</span>
          </NavLink>
        </header>

        <main className="flex-1 min-w-0">
        {user?.must_change_password && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-6 py-3">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {user.role === "admin" ? (
                    <>
                      安全提醒：您目前仍使用預設或初始管理員密碼（<code className="font-mono text-amber-300">admin123</code>），請立即更換高強度密碼以保障工作站安全。
                    </>
                  ) : (
                    <>
                      安全提醒：您為首次登入或管理員剛重設您的初始密碼，請立即更換為個人專屬密碼以確保帳號安全。
                    </>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPwError(null);
                  setShowPwModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                立即更換密碼
              </button>
            </div>
          </div>
        )}
        <div className="app-main-container">{children}</div>
      </main>
      </div>

      {showPwModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
              <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-400" />
                變更帳號登入密碼
              </h3>
              <button
                type="button"
                onClick={() => setShowPwModal(false)}
                className="text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePasswordSubmit} className="p-6 space-y-4">
              {pwError && (
                <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300">
                  {pwError}
                </div>
              )}
              <div>
                <label className="block text-xs text-slate-400 mb-1">目前密碼</label>
                <input
                  type="password"
                  required
                  value={curPw}
                  onChange={(e) => setCurPw(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">新密碼（至少 6 碼）</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">確認新密碼</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPwModal(false)}
                  className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  稍後再說
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
                >
                  {pwSaving ? "更新中..." : "確認更新密碼"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
