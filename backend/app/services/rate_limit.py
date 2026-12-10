from collections import deque
import threading
import time


class LoginRateLimiter:
    """In-memory sliding-window rate limiter for failed login attempts."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._ip_failures: dict[str, deque[float]] = {}
        self._pair_failures: dict[str, deque[float]] = {}

    def _prune(self, bucket: deque[float], cutoff: float) -> None:
        while bucket and bucket[0] < cutoff:
            bucket.popleft()

    def check_blocked(
        self,
        ip: str,
        username: str,
        max_attempts: int,
        window_seconds: int,
    ) -> int:
        """Return remaining wait seconds if blocked, else 0."""
        if max_attempts <= 0 or window_seconds <= 0:
            return 0
        now = time.monotonic()
        cutoff = now - window_seconds
        pair_key = f"{ip}:{username}"

        with self._lock:
            for key, store, limit in (
                (pair_key, self._pair_failures, max_attempts),
                (ip, self._ip_failures, max_attempts * 2),
            ):
                bucket = store.get(key)
                if not bucket:
                    continue
                self._prune(bucket, cutoff)
                if len(bucket) >= limit:
                    retry_after = max(1, int(bucket[0] + window_seconds - now))
                    return retry_after
        return 0

    def record_failure(self, ip: str, username: str, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        pair_key = f"{ip}:{username}"
        with self._lock:
            for key, store in ((pair_key, self._pair_failures), (ip, self._ip_failures)):
                bucket = store.setdefault(key, deque())
                self._prune(bucket, cutoff)
                bucket.append(now)

    def reset_success(self, ip: str, username: str) -> None:
        pair_key = f"{ip}:{username}"
        with self._lock:
            self._pair_failures.pop(pair_key, None)

    def clear(self) -> None:
        with self._lock:
            self._ip_failures.clear()
            self._pair_failures.clear()


login_rate_limiter = LoginRateLimiter()
