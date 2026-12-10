from dataclasses import dataclass
from email.message import EmailMessage
import json
import smtplib
import threading
import time
import urllib.request
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import SessionLocal
from ..models import NotificationSetting


@dataclass
class EffectiveNotificationConfig:
    webhook_url: str
    smtp_host: str
    smtp_port: int
    smtp_username: str
    smtp_password: str
    smtp_use_tls: bool
    email_from: str
    email_to: str
    notify_gpu_idle: bool
    notify_storage_over: bool


class AlertNotifier:
    """Multi-channel alert notifier (Discord/Slack Webhook + SMTP Email) with cooldown dedup."""

    def __init__(self) -> None:
        self._last_sent: dict[str, float] = {}
        self._lock = threading.Lock()

    def get_effective_config(self, db: Session | None = None) -> EffectiveNotificationConfig:
        settings = get_settings()
        row: NotificationSetting | None = None
        owns_db = False
        try:
            if db is None:
                db = SessionLocal()
                owns_db = True
            row = db.get(NotificationSetting, 1)
        except Exception:
            row = None
        finally:
            if owns_db and db is not None:
                db.close()

        if row is not None:
            return EffectiveNotificationConfig(
                webhook_url=row.webhook_url.strip(),
                smtp_host=row.smtp_host.strip(),
                smtp_port=row.smtp_port,
                smtp_username=row.smtp_username.strip(),
                smtp_password=row.smtp_password,
                smtp_use_tls=row.smtp_use_tls,
                email_from=row.email_from.strip(),
                email_to=row.email_to.strip(),
                notify_gpu_idle=row.notify_gpu_idle,
                notify_storage_over=row.notify_storage_over,
            )

        return EffectiveNotificationConfig(
            webhook_url=settings.alert_webhook_url.strip(),
            smtp_host=settings.smtp_host.strip(),
            smtp_port=settings.smtp_port,
            smtp_username=settings.smtp_username.strip(),
            smtp_password=settings.smtp_password,
            smtp_use_tls=settings.smtp_use_tls,
            email_from=settings.alert_email_from.strip(),
            email_to=settings.alert_email_to.strip(),
            notify_gpu_idle=True,
            notify_storage_over=True,
        )

    def _deliver_webhook(self, webhook_url: str, station_name: str, title: str, message: str) -> tuple[bool, str]:
        if not webhook_url:
            return False, "未設定 Webhook URL"
        payload = json.dumps(
            {
                "content": f"**[{station_name}] {title}**\n{message}",
                "text": f"[{station_name}] {title}: {message}",
            }
        ).encode("utf-8")
        try:
            req = urllib.request.Request(
                webhook_url,
                data=payload,
                headers={"Content-Type": "application/json", "User-Agent": "LabWorkstation/1.0"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=6) as resp:
                return 200 <= resp.status < 300, f"HTTP {resp.status}"
        except Exception as exc:
            return False, str(exc)

    def _deliver_email(
        self, cfg: EffectiveNotificationConfig, station_name: str, title: str, message: str
    ) -> tuple[bool, str]:
        if not cfg.smtp_host or not cfg.email_to:
            return False, "未設定 SMTP 主機或收件人"
        recipients = [addr.strip() for addr in cfg.email_to.split(",") if addr.strip()]
        if not recipients:
            return False, "收件人格式為空"

        sender = cfg.email_from or cfg.smtp_username or f"noreply@{cfg.smtp_host}"
        msg = EmailMessage()
        msg["Subject"] = f"[{station_name}] {title}"
        msg["From"] = sender
        msg["To"] = ", ".join(recipients)
        msg.set_content(f"{station_name} 通知：\n\n{title}\n{message}\n")

        try:
            if cfg.smtp_port == 465 and cfg.smtp_use_tls:
                with smtplib.SMTP_SSL(cfg.smtp_host, cfg.smtp_port, timeout=8) as server:
                    if cfg.smtp_username and cfg.smtp_password:
                        server.login(cfg.smtp_username, cfg.smtp_password)
                    server.send_message(msg)
            else:
                with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=8) as server:
                    if cfg.smtp_use_tls:
                        server.starttls()
                    if cfg.smtp_username and cfg.smtp_password:
                        server.login(cfg.smtp_username, cfg.smtp_password)
                    server.send_message(msg)
            return True, f"已寄送至 {len(recipients)} 位收件人"
        except Exception as exc:
            return False, str(exc)

    def send_once(
        self,
        dedup_key: str,
        title: str,
        message: str,
        cooldown_seconds: float = 900.0,
        db: Session | None = None,
    ) -> bool:
        settings = get_settings()
        cfg = self.get_effective_config(db)
        if dedup_key.startswith("gpu-idle") and not cfg.notify_gpu_idle:
            return False
        if dedup_key.startswith("storage-over") and not cfg.notify_storage_over:
            return False

        now = time.monotonic()
        with self._lock:
            last = self._last_sent.get(dedup_key)
            if last is not None and (now - last) < cooldown_seconds:
                return False
            self._last_sent[dedup_key] = now

        has_webhook = bool(cfg.webhook_url)
        has_email = bool(cfg.smtp_host and cfg.email_to)
        if not has_webhook and not has_email:
            return False

        def _dispatch() -> None:
            if has_webhook:
                self._deliver_webhook(cfg.webhook_url, settings.workstation_name, title, message)
            if has_email:
                self._deliver_email(cfg, settings.workstation_name, title, message)

        threading.Thread(target=_dispatch, daemon=True).start()
        return True

    def send_test(self, db: Session) -> dict[str, dict[str, object]]:
        settings = get_settings()
        cfg = self.get_effective_config(db)
        title = "系統測試通知"
        message = "這是一封來自 LabWorkstation Manager 的測試通知，代表通知管道連線設定正確。"

        if cfg.webhook_url:
            wh_ok, wh_detail = self._deliver_webhook(cfg.webhook_url, settings.workstation_name, title, message)
            wh_res = {"enabled": True, "ok": wh_ok, "detail": wh_detail}
        else:
            wh_res = {"enabled": False, "ok": False, "detail": "尚未設定 Discord / Slack Webhook URL"}

        if cfg.smtp_host and cfg.email_to:
            em_ok, em_detail = self._deliver_email(cfg, settings.workstation_name, title, message)
            em_res = {"enabled": True, "ok": em_ok, "detail": em_detail}
        else:
            em_res = {"enabled": False, "ok": False, "detail": "尚未設定 SMTP 主機或收件人 Email"}

        return {"webhook": wh_res, "email": em_res}

    def clear_cache(self) -> None:
        with self._lock:
            self._last_sent.clear()


alert_notifier = AlertNotifier()
