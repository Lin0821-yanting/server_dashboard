import { useEffect, useState } from "react";
import { ScrollText } from "lucide-react";
import { api } from "../api/client";
import type { AuditLogItem } from "../types";

export function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void api
      .listAuditLogs(150)
      .then(setLogs)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
          <ScrollText className="w-6 h-6 text-indigo-400" />
          系統稽核日誌
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          追蹤平台帳號建立、容器分配與啟停操作紀錄
        </p>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 overflow-x-auto">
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
                  尚無稽核紀錄
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2.5 text-xs text-slate-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString("zh-TW")}
                  </td>
                  <td className="px-4 py-2.5 font-medium text-slate-200">
                    @{log.actor_username}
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
    </div>
  );
}
