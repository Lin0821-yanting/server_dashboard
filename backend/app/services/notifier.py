import json
import threading
import time
import urllib.request

from ..config import get_settings


class AlertNotifier:
    """Best-effort webhook notifier with cooldown deduplication for GPU & quota alerts."""

    def __init__(self) -> None:
        self._last_sent: dict[str, float] = {}
        self._lock = threading.Lock()

    def send_once(self, dedup_key: str, title: str, message: str, cooldown_seconds: float = 900.0) -> bool:
        settings = get_settings()
        webhook_url = settings.alert_webhook_url.strip()
        now = time.monotonic()
        with self._lock:
            last = self._last_sent.get(dedup_key)
            if last is not None and (now - last) < cooldown_seconds:
                return False
            self._last_sent[dedup_key] = now

        if not webhook_url:
            return False

        payload = json.dumps(
            {
                "content": f"**[{settings.workstation_name}] {title}**\n{message}",
                "text": f"[{settings.workstation_name}] {title}: {message}",
            }
        ).encode("utf-8")

        def _post() -> None:
            try:
                req = urllib.request.Request(
                    webhook_url,
                    data=payload,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=5):
                    pass
            except Exception:
                pass

        threading.Thread(target=_post, daemon=True).start()
        return True

    def clear_cache(self) -> None:
        with self._lock:
            self._last_sent.clear()


alert_notifier = AlertNotifier()
