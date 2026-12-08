import os
import time
import psutil
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import ContainerInstance, User
from ..schemas import DiskStatus, StorageSummaryOut, UserStorageItem

CACHE_TTL_SECONDS = 10.0


class StorageService:
    def __init__(self) -> None:
        self._dir_cache: dict[str, tuple[float, int]] = {}

    def clear_cache(self) -> None:
        self._dir_cache.clear()

    def _resolve_existing_path(self, target_path: str) -> str:
        cur = target_path
        while cur:
            if os.path.exists(cur):
                return cur
            parent = os.path.dirname(cur)
            if parent == cur:
                break
            cur = parent
        return os.path.abspath(".")

    def get_workspace_disk_status(self) -> DiskStatus:
        settings = get_settings()
        probe_path = self._resolve_existing_path(settings.host_workspace_root)
        usage = psutil.disk_usage(probe_path)
        return DiskStatus(
            mount_point=settings.host_workspace_root,
            total_gb=round(usage.total / (1024**3), 1),
            used_gb=round(usage.used / (1024**3), 1),
            free_gb=round(usage.free / (1024**3), 1),
            usage_percent=round(usage.percent, 1),
        )

    def get_dir_size_bytes(self, path: str, use_cache: bool = True) -> int:
        now = time.time()
        if use_cache and path in self._dir_cache:
            expires_at, cached_size = self._dir_cache[path]
            if now < expires_at:
                return cached_size

        if not os.path.exists(path):
            return 0

        total = 0
        stack = [path]
        while stack:
            current_dir = stack.pop()
            try:
                with os.scandir(current_dir) as it:
                    for entry in it:
                        try:
                            if entry.is_symlink():
                                continue
                            if entry.is_dir(follow_symlinks=False):
                                stack.append(entry.path)
                            elif entry.is_file(follow_symlinks=False):
                                total += entry.stat(follow_symlinks=False).st_size
                        except (OSError, PermissionError):
                            continue
            except (OSError, PermissionError):
                continue

        self._dir_cache[path] = (now + CACHE_TTL_SECONDS, total)
        return total

    def get_user_storage_gb(self, username: str, use_cache: bool = True) -> float:
        settings = get_settings()
        user_root = os.path.join(settings.host_workspace_root, username)
        total_bytes = self.get_dir_size_bytes(user_root, use_cache=use_cache)
        return round(total_bytes / (1024**3), 2)

    def get_container_storage_gb(
        self, username: str, container_name: str, use_cache: bool = True
    ) -> float:
        settings = get_settings()
        container_root = os.path.join(settings.host_workspace_root, username, container_name)
        total_bytes = self.get_dir_size_bytes(container_root, use_cache=use_cache)
        return round(total_bytes / (1024**3), 2)

    def build_user_item(self, db: Session, user: User, use_cache: bool = True) -> UserStorageItem:
        settings = get_settings()
        used_gb = self.get_user_storage_gb(user.username, use_cache=use_cache)
        quota_gb = max(user.max_storage_gb, 1)
        usage_percent = round((used_gb / quota_gb) * 100, 1)
        containers_count = (
            db.query(ContainerInstance).filter(ContainerInstance.user_id == user.id).count()
        )
        return UserStorageItem(
            user_id=user.id,
            username=user.username,
            display_name=user.display_name,
            used_gb=used_gb,
            quota_gb=user.max_storage_gb,
            usage_percent=usage_percent,
            is_over_quota=used_gb > user.max_storage_gb,
            containers_count=containers_count,
            workspace_path=f"{settings.host_workspace_root}/{user.username}",
        )

    def build_summary(
        self, db: Session, current_user: User, refresh: bool = False
    ) -> StorageSummaryOut:
        if refresh:
            self.clear_cache()

        workspace_disk = self.get_workspace_disk_status()
        me_item = self.build_user_item(db, current_user, use_cache=not refresh)

        if current_user.role == "admin":
            all_users = db.query(User).order_by(User.id.asc()).all()
            user_items = [self.build_user_item(db, u, use_cache=True) for u in all_users]
            user_items.sort(key=lambda x: x.used_gb, reverse=True)
        else:
            user_items = [me_item]

        return StorageSummaryOut(
            workspace_disk=workspace_disk,
            me=me_item,
            users=user_items,
        )


storage_service = StorageService()
