import React, { useEffect, useState } from "react";
import { Bell, CheckCircle2, Send, X } from "lucide-react";
import { api } from "../api/client";
import type { NotificationTestOut } from "../types";

interface NotificationSettingsModalProps {
  onClose: () => void;
}

export function NotificationSettingsModal({ onClose }: NotificationSettingsModalProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<NotificationTestOut | null>(null);

  const [webhookUrl, setWebhookUrl] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUsername, setSmtpUsername] = useState("");
  const [smtpPassword, setSmtpPassword] = useState("");
  const [smtpPasswordSet, setSmtpPasswordSet] = useState(false);
  const [smtpUseTls, setSmtpUseTls] = useState(true);
  const [emailFrom, setEmailFrom] = useState("");
  const [emailTo, setEmailTo] = useState("");
  const [notifyGpuIdle, setNotifyGpuIdle] = useState(true);
  const [notifyStorageOver, setNotifyStorageOver] = useState(true);

  useEffect(() => {
    void api
      .getNotifications()
      .then((cfg) => {
        setWebhookUrl(cfg.webhook_url);
        setSmtpHost(cfg.smtp_host);
        setSmtpPort(cfg.smtp_port);
        setSmtpUsername(cfg.smtp_username);
        setSmtpPasswordSet(cfg.smtp_password_set);
        setSmtpUseTls(cfg.smtp_use_tls);
        setEmailFrom(cfg.email_from);
        setEmailTo(cfg.email_to);
        setNotifyGpuIdle(cfg.notify_gpu_idle);
        setNotifyStorageOver(cfg.notify_storage_over);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "無法載入通知設定"))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await api.updateNotifications({
        webhook_url: webhookUrl,
        smtp_host: smtpHost,
        smtp_port: smtpPort,
        smtp_username: smtpUsername,
        ...(smtpPassword ? { smtp_password: smtpPassword } : {}),
        smtp_use_tls: smtpUseTls,
        email_from: emailFrom,
        email_to: emailTo,
        notify_gpu_idle: notifyGpuIdle,
        notify_storage_over: notifyStorageOver,
      });
      setSmtpPasswordSet(res.smtp_password_set);
      setSmtpPassword("");
      setSavedMsg("通知設定已儲存");
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      const res = await api.testNotifications();
      setTestResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "發送測試通知失敗");
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
            <Bell className="w-4 h-4 text-indigo-400" />
            通知整合設定（Discord / Slack Webhook & Email）
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}
          {savedMsg && (
            <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {savedMsg}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-sm text-slate-400">載入設定中...</div>
          ) : (
            <>
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-300">
                  Discord / Slack Webhook URL
                </label>
                <input
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-300">SMTP Email 通知設定（選填）</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">SMTP 主機</label>
                    <input
                      type="text"
                      value={smtpHost}
                      onChange={(e) => setSmtpHost(e.target.value)}
                      placeholder="例如 smtp.gmail.com"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Port</label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={smtpPort}
                      onChange={(e) => setSmtpPort(Number(e.target.value))}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">SMTP 帳號</label>
                    <input
                      type="text"
                      value={smtpUsername}
                      onChange={(e) => setSmtpUsername(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      SMTP 密碼{smtpPasswordSet ? "（已設定，留空不改）" : ""}
                    </label>
                    <input
                      type="password"
                      value={smtpPassword}
                      onChange={(e) => setSmtpPassword(e.target.value)}
                      placeholder={smtpPasswordSet ? "••••••••" : "App Password"}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={smtpUseTls}
                        onChange={(e) => setSmtpUseTls(e.target.checked)}
                      />
                      啟用 TLS / SSL
                    </label>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">寄件者 Email</label>
                    <input
                      type="email"
                      value={emailFrom}
                      onChange={(e) => setEmailFrom(e.target.value)}
                      placeholder="lab-bot@example.edu"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-slate-400 mb-1">
                      收件者 Email（多筆請以逗號分隔）
                    </label>
                    <input
                      type="text"
                      value={emailTo}
                      onChange={(e) => setEmailTo(e.target.value)}
                      placeholder="admin@lab.edu, lead@lab.edu"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-sm text-slate-100"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-6 text-xs text-slate-300">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyGpuIdle}
                    onChange={(e) => setNotifyGpuIdle(e.target.checked)}
                  />
                  GPU 獨佔閒置超時警告／自動停止時發送通知
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyStorageOver}
                    onChange={(e) => setNotifyStorageOver(e.target.checked)}
                  />
                  儲存空間超標阻擋時發送通知
                </label>
              </div>

              {testResult && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-xs space-y-1.5">
                  <div className="font-semibold text-slate-200">測試送出結果：</div>
                  <div className={testResult.webhook.ok ? "text-emerald-300" : "text-slate-400"}>
                    • Webhook：{testResult.webhook.enabled ? (testResult.webhook.ok ? `成功 (${testResult.webhook.detail})` : `失敗 (${testResult.webhook.detail})`) : testResult.webhook.detail}
                  </div>
                  <div className={testResult.email.ok ? "text-emerald-300" : "text-slate-400"}>
                    • Email：{testResult.email.enabled ? (testResult.email.ok ? `成功 (${testResult.email.detail})` : `失敗 (${testResult.email.detail})`) : testResult.email.detail}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={testing}
                  onClick={() => void handleTest()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testing ? "發送測試中..." : "發送測試通知"}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  >
                    關閉
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
                  >
                    {saving ? "儲存中..." : "儲存設定"}
                  </button>
                </div>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
