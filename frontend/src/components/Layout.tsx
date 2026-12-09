import React from "react";
import { NavLink } from "react-router-dom";
import {
  Activity,
  Box,
  Cpu,
  HardDrive,
  LogOut,
  ScrollText,
  Server,
  Shield,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const { user, logout } = useAuth();

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? "bg-indigo-600/20 text-indigo-300 border border-indigo-500/30"
        : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/70"
    }`;

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100">
      <aside className="w-64 shrink-0 sticky top-0 h-screen border-r border-slate-800/80 bg-slate-900/60 flex flex-col">
        <div className="shrink-0 p-5 border-b border-slate-800/80">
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
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            工作站與開發環境
          </div>
          <NavLink to="/" end className={navLinkClass}>
            <Activity className="w-4 h-4" />
            即時狀態儀表板
          </NavLink>
          <NavLink to="/environments" className={navLinkClass}>
            <Box className="w-4 h-4" />
            我的開發環境
          </NavLink>

          {user?.role === "admin" && (
            <>
              <div className="pt-4 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                管理者控制台
              </div>
              <NavLink to="/admin/containers" className={navLinkClass}>
                <Cpu className="w-4 h-4" />
                容器與資源分配
              </NavLink>
              <NavLink to="/admin/users" className={navLinkClass}>
                <Users className="w-4 h-4" />
                使用者與配額管理
              </NavLink>
              <NavLink to="/admin/images" className={navLinkClass}>
                <HardDrive className="w-4 h-4" />
                映像檔模板管理
              </NavLink>
              <NavLink to="/admin/audit" className={navLinkClass}>
                <ScrollText className="w-4 h-4" />
                系統稽核日誌
              </NavLink>
            </>
          )}
        </nav>

        <div className="shrink-0 p-4 border-t border-slate-800/80 bg-slate-900/40">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-slate-100 truncate">
                {user?.display_name}
              </div>
              <div className="text-xs text-slate-400 truncate">@{user?.username}</div>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                user?.role === "admin"
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                  : "bg-sky-500/15 text-sky-300 border border-sky-500/30"
              }`}
            >
              {user?.role === "admin" && <Shield className="w-3 h-3" />}
              {user?.role === "admin" ? "管理者" : "使用者"}
            </span>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            登出系統
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="max-w-7xl mx-auto p-6">{children}</div>
      </main>
    </div>
  );
}
