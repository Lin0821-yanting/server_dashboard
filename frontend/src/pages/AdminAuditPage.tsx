import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ScrollText, Search, User } from "lucide-react";
import { api } from "../api/client";
import { Pagination } from "../components/Pagination";
import type { AuditLogItem } from "../types";

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [users, setUsers] = useState<string[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedUser, setSelectedUser] = useState("");
  const [selectedAction, setSelectedAction] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Debounce search query slightly for smooth typing
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listAuditLogsPaged({
        page,
        pageSize,
        user: selectedUser || undefined,
        action: selectedAction || undefined,
        q: searchQuery || undefined,
      });
      setLogs(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
      setUsers(res.users);
      setActions(res.actions);
      if (res.page !== page) {
        setPage(res.page);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "無法載入稽核日誌");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, selectedUser, selectedAction, searchQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetFilters = () => {
    setSelectedUser("");
    setSelectedAction("");
    setSearchInput("");
    setSearchQuery("");
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <ScrollText className="w-6 h-6 text-indigo-400" />
            系統稽核日誌
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            追蹤平台帳號建立、容器分配與啟停操作紀錄，支援依使用者與動作快速篩選
          </p>
        </div>

        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          重新整理
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5">
              <User className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <select
                value={selectedUser}
                onChange={(e) => {
                  setSelectedUser(e.target.value);
                  setPage(1);
                }}
                aria-label="依使用者過濾"
                className="bg-transparent text-xs text-slate-100 focus:outline-none"
              >
                <option value="" className="bg-slate-900">
                  全部使用者
                </option>
                {users.map((u) => (
                  <option key={u} value={u} className="bg-slate-900">
                    @{u}
                  </option>
                ))}
              </select>
            </div>

            <select
              value={selectedAction}
              onChange={(e) => {
                setSelectedAction(e.target.value);
                setPage(1);
              }}
              aria-label="依動作過濾"
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="">全部動作</option>
              {actions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>

            {(selectedUser || selectedAction || searchInput) && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-2.5 py-1.5 rounded-lg text-xs text-slate-300 bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                清除篩選
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="搜尋目標或詳細內容..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="rounded-lg bg-slate-950 border border-slate-700 pl-8 pr-3 py-1.5 text-xs text-slate-100 w-52 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              aria-label="每頁顯示筆數"
              className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value={10}>每頁 10 筆</option>
              <option value={20}>每頁 20 筆</option>
              <option value={50}>每頁 50 筆</option>
            </select>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      {/* Mobile Audit Log Cards */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-8 text-center text-sm text-slate-500">
            載入中...
          </div>
        ) : logs.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-8 text-center text-sm text-slate-500">
            沒有符合條件的稽核紀錄
          </div>
        ) : (
          logs.map((log) => (
            <div
              key={log.id}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="px-2 py-0.5 rounded bg-slate-800 font-mono text-indigo-300">
                  {log.action}
                </span>
                <span className="text-slate-500">
                  {new Date(log.created_at).toLocaleString("zh-TW")}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedUser(log.actor_username);
                    setPage(1);
                  }}
                  className="font-medium text-indigo-300 hover:underline cursor-pointer"
                >
                  @{log.actor_username}
                </button>
                <span className="text-slate-500">→</span>
                <span className="font-medium break-all">{log.target}</span>
              </div>
              {log.detail && <div className="text-slate-400 break-all">{log.detail}</div>}
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block rounded-xl border border-slate-800 bg-slate-900/70 overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase text-slate-400 border-b border-slate-800 bg-slate-950/50">
            <tr>
              <th className="px-4 py-3">時間</th>
              <th className="px-4 py-3">操作者</th>
              <th className="px-4 py-3">動作</th>
              <th className="px-4 py-3">目標</th>
              <th className="px-4 py-3">詳細內容</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  載入中...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  沒有符合條件的稽核紀錄
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 text-xs text-slate-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString("zh-TW")}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUser(log.actor_username);
                        setPage(1);
                      }}
                      title="點擊只看此使用者的紀錄"
                      className="hover:text-indigo-300 cursor-pointer"
                    >
                      @{log.actor_username}
                    </button>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="px-2 py-0.5 rounded bg-slate-800 font-mono text-xs text-indigo-300">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-200">{log.target}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-400">{log.detail}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        totalPages={totalPages}
        onPageChange={setPage}
      />
    </div>
  );
}
