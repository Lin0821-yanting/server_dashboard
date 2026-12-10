import React, { useState } from "react";
import { Server } from "lucide-react";
import { ThemeSwitcher } from "../components/ThemeSwitcher";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const { login } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "登入失敗");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 relative">
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeSwitcher variant="compact" />
      </div>
      <div className="w-full max-w-md rounded-2xl border border-slate-800/90 bg-slate-900/85 backdrop-blur-md p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-7">
          <div className="p-3.5 rounded-2xl bg-indigo-600/15 border border-indigo-500/35 text-indigo-400 mb-3.5 shadow-sm">
            <Server className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-100">LabWorkstation Manager</h1>
          <p className="text-sm text-slate-400 mt-1.5">
            實驗室工作站資源監控與開發容器管理平台
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">使用者帳號</label>
            <input
              type="text"
              required
              autoFocus
              placeholder="請輸入帳號（預設管理員：admin）"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-lg bg-slate-950/80 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-shadow"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">密碼</label>
            <input
              type="password"
              required
              placeholder="請輸入密碼"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg bg-slate-950/80 border border-slate-700 px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-shadow"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            {loading ? "驗證登入中..." : "登入平台"}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-800/80 text-xs text-slate-500 text-center">
          硬體規格：Intel Core i7-14700 · NVIDIA RTX 4500
        </div>
      </div>
    </div>
  );
}
