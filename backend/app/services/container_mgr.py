from datetime import datetime, timezone
import io
import math
import os
import re
import secrets
import socket
import tarfile
import threading
import time
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import AppSetting, ContainerInstance, ImageTemplate, User
from ..schemas import (
    ContainerConnectionInfo,
    ContainerCreate,
    ContainerOut,
    ContainerStatsOut,
    ContainerUpdate,
)
from .notifier import alert_notifier
from .storage import storage_service


class ContainerManager:
    def __init__(self) -> None:
        self.settings = get_settings()
        self._docker_client = None
        self._mode: str | None = None
        self._pulling_images: set[str] = set()
        self._pull_errors: dict[str, str] = {}
        self._pull_progress: dict[str, str] = {}
        self._pull_percent: dict[str, float | None] = {}
        self._build_logs: dict[str, list[str]] = {}
        self._last_reconcile_at: float = 0.0

    def get_mode(self) -> str:
        if self._mode is not None:
            return self._mode

        requested = self.settings.docker_mode.lower()
        if requested == "simulation":
            self._mode = "simulation"
            return self._mode

        try:
            import docker

            client = docker.from_env()
            client.ping()
            self._docker_client = client
            self._mode = "real"
            return self._mode
        except Exception as exc:
            if requested == "real":
                raise RuntimeError(f"Docker Engine unavailable in 'real' mode: {exc}") from exc
            self._mode = "simulation"
            return self._mode

    def _is_port_free_on_host(self, port: int) -> bool:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.1)
            return s.connect_ex(("127.0.0.1", port)) != 0

    def allocate_ports(self, db: Session, count: int) -> list[int]:
        used_ports: set[int] = set()
        rows = db.query(
            ContainerInstance.ssh_port,
            ContainerInstance.jupyter_port,
            ContainerInstance.codeserver_port,
            ContainerInstance.extra_port,
        ).all()
        for ssh_p, jup_p, code_p, ext_p in rows:
            for p in (ssh_p, jup_p, code_p, ext_p):
                if p is not None:
                    used_ports.add(p)

        range_start = self.settings.port_range_start
        range_end = self.settings.port_range_end

        # Advance monotonically past recently freed ports to avoid SSH known_hosts collisions
        cursor_row = db.get(AppSetting, "next_port_cursor")
        if cursor_row and cursor_row.value.isdigit():
            start_cursor = int(cursor_row.value)
        else:
            in_range_used = [p for p in used_ports if range_start <= p <= range_end]
            start_cursor = max(in_range_used) + 1 if in_range_used else range_start

        if start_cursor < range_start or start_cursor > range_end:
            start_cursor = range_start

        candidates = list(range(start_cursor, range_end + 1)) + list(
            range(range_start, start_cursor)
        )
        allocated: list[int] = []
        for candidate in candidates:
            if candidate in used_ports or candidate in allocated:
                continue
            if self._is_port_free_on_host(candidate):
                allocated.append(candidate)
                if len(allocated) == count:
                    next_cursor = allocated[-1] + 1
                    if next_cursor > range_end:
                        next_cursor = range_start
                    if cursor_row:
                        cursor_row.value = str(next_cursor)
                    else:
                        db.add(AppSetting(key="next_port_cursor", value=str(next_cursor)))
                    return allocated

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No available ports left in configured port range",
        )

    def check_gpu_conflict(self, db: Session, target_gpu_mode: str, exclude_container_id: int | None = None) -> None:
        if target_gpu_mode == "none":
            return

        query = db.query(ContainerInstance).filter(ContainerInstance.status == "running")
        if exclude_container_id is not None:
            query = query.filter(ContainerInstance.id != exclude_container_id)
        running = query.all()

        if target_gpu_mode == "exclusive":
            gpu_users = [c for c in running if c.gpu_mode != "none"]
            if gpu_users:
                names = ", ".join(f"{c.name} ({c.owner.username})" for c in gpu_users)
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"無法啟動獨佔 GPU 模式，目前已有容器使用 GPU：{names}",
                )
        elif target_gpu_mode == "shared":
            exclusive_holders = [c for c in running if c.gpu_mode == "exclusive"]
            if exclusive_holders:
                names = ", ".join(f"{c.name} ({c.owner.username})" for c in exclusive_holders)
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"目前 RTX 4500 已被獨佔訓練容器鎖定：{names}",
                )

    def _validate_resource_limits(
        self,
        db: Session,
        user: User,
        cpu_limit: float,
        ram_limit_gb: int,
        storage_quota_gb: int,
        gpu_mode: str,
        exclude_container_id: int | None = None,
    ) -> None:
        """Ensure aggregate container resources across all of the user's containers stay within quotas."""
        query = db.query(ContainerInstance).filter(ContainerInstance.user_id == user.id)
        if exclude_container_id is not None:
            query = query.filter(ContainerInstance.id != exclude_container_id)
        existing_containers = query.all()

        used_cpu = round(sum(c.cpu_limit for c in existing_containers), 2)
        used_ram = sum(c.ram_limit_gb for c in existing_containers)
        used_storage = sum(c.storage_quota_gb for c in existing_containers)

        total_cpu = round(used_cpu + cpu_limit, 2)
        total_ram = used_ram + ram_limit_gb
        total_storage = used_storage + storage_quota_gb

        if total_cpu > user.max_cpu_cores:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"CPU 總配額 ({total_cpu} cores) 將超過使用者上限 ({user.max_cpu_cores} cores，"
                    f"名下既有容器已佔 {used_cpu} cores)"
                ),
            )
        if total_ram > user.max_ram_gb:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"RAM 總配額 ({total_ram} GB) 將超過使用者上限 ({user.max_ram_gb} GB，"
                    f"名下既有容器已佔 {used_ram} GB)"
                ),
            )
        if total_storage > user.max_storage_gb:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"儲存總配額 ({total_storage} GB) 將超過使用者上限 ({user.max_storage_gb} GB，"
                    f"名下既有容器已佔 {used_storage} GB)"
                ),
            )
        if gpu_mode != "none" and not user.allow_gpu:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="該使用者目前未被授權使用 GPU 資源",
            )

    def _check_storage_enforcement(
        self, db: Session, user: User, instance: ContainerInstance | None = None
    ) -> None:
        """Block container creation/startup when real disk usage exceeds configured quotas."""
        if not self.settings.enforce_storage_quota_on_start:
            return
        user_used = storage_service.get_user_storage_gb(user.username, use_cache=False)
        if user_used > user.max_storage_gb:
            alert_notifier.send_once(
                f"storage-over-user:{user.id}",
                "儲存空間超標阻擋",
                f"使用者 @{user.username} 已使用 {user_used} GB（配額 {user.max_storage_gb} GB），已禁止啟動或建立容器。",
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"儲存空間已超標（目前個人目錄已用 {user_used} GB / 上限 {user.max_storage_gb} GB），"
                    "已禁止啟動或建立新容器。請先清理暫存模型與資料，或聯繫管理員調高配額。"
                ),
            )
        if instance is not None:
            c_used = storage_service.get_container_storage_gb(
                user.username, instance.name, use_cache=False
            )
            if c_used > instance.storage_quota_gb:
                alert_notifier.send_once(
                    f"storage-over-container:{instance.id}",
                    "容器空間超標阻擋",
                    f"容器 {instance.name}（@{user.username}）目錄已用 {c_used} GB（配額 {instance.storage_quota_gb} GB），已禁止啟動。",
                )
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"容器工作區空間已超標（目前 {c_used} GB / 配額 {instance.storage_quota_gb} GB），"
                        "已禁止啟動容器。請先清理 /workspace 或調整容器配額。"
                    ),
                )

    def validate_user_quotas(self, db: Session, user: User, payload: ContainerCreate) -> None:
        self._validate_resource_limits(
            db=db,
            user=user,
            cpu_limit=payload.cpu_limit,
            ram_limit_gb=payload.ram_limit_gb,
            storage_quota_gb=payload.storage_quota_gb,
            gpu_mode=payload.gpu_mode,
        )

    def create_container(self, db: Session, payload: ContainerCreate) -> ContainerInstance:
        user = db.get(User, payload.user_id)
        if not user or not user.is_active:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到目標使用者或帳號已停用")

        image = db.get(ImageTemplate, payload.image_id)
        if not image:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到指定的映像檔模板")

        existing = db.query(ContainerInstance).filter(ContainerInstance.name == payload.name).first()
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"容器名稱 '{payload.name}' 已存在")

        self.validate_user_quotas(db, user, payload)
        self._check_storage_enforcement(db, user)
        self.check_gpu_conflict(db, payload.gpu_mode)

        ports_needed = 1  # extra_port (e.g. TensorBoard)
        if image.has_ssh:
            ports_needed += 1
        if image.has_jupyter:
            ports_needed += 1
        if image.has_codeserver:
            ports_needed += 1

        allocated = self.allocate_ports(db, ports_needed)
        idx = 0
        ssh_port = allocated[idx] if image.has_ssh else None
        if image.has_ssh:
            idx += 1
        jupyter_port = allocated[idx] if image.has_jupyter else None
        if image.has_jupyter:
            idx += 1
        codeserver_port = allocated[idx] if image.has_codeserver else None
        if image.has_codeserver:
            idx += 1
        extra_port = allocated[idx]

        jupyter_token = secrets.token_hex(12)
        ssh_password = secrets.token_urlsafe(9)
        mode = self.get_mode()

        if mode == "real":
            if not self.image_exists(image.docker_image):
                status_note = "（背景正在下載中，請稍候再試）" if image.docker_image in self._pulling_images else ""
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        f"映像檔 '{image.docker_image}' 尚未下載至工作站本機{status_note}。"
                        "請先前往「映像檔模板管理」點擊 Pull（或在工作站執行 docker pull）完成下載後再建立容器。"
                    ),
                )
            container_id = self._create_real_docker_container(
                name=payload.name,
                username=user.username,
                image=image,
                payload=payload,
                ssh_port=ssh_port,
                jupyter_port=jupyter_port,
                codeserver_port=codeserver_port,
                extra_port=extra_port,
                jupyter_token=jupyter_token,
                ssh_password=ssh_password,
            )
        else:
            container_id = f"sim-{secrets.token_hex(6)}"

        instance = ContainerInstance(
            container_id=container_id,
            name=payload.name,
            user_id=user.id,
            image_id=image.id,
            cpu_limit=payload.cpu_limit,
            ram_limit_gb=payload.ram_limit_gb,
            shm_size_gb=payload.shm_size_gb,
            storage_quota_gb=payload.storage_quota_gb,
            gpu_mode=payload.gpu_mode,
            mount_datasets=payload.mount_datasets,
            ssh_port=ssh_port,
            jupyter_port=jupyter_port,
            codeserver_port=codeserver_port,
            extra_port=extra_port,
            jupyter_token=jupyter_token,
            ssh_password=ssh_password,
            status="running",
            notes=payload.notes,
            last_started_at=datetime.now(timezone.utc),
        )
        db.add(instance)
        db.commit()
        db.refresh(instance)
        return instance

    def build_startup_command(
        self,
        ssh_port: int | None,
        jupyter_port: int | None,
        codeserver_port: int | None,
    ) -> str:
        setup_parts = [
            "touch /tmp/lab-init.log",
            "exec >/tmp/lab-init.log 2>&1",
            "echo '[LabInit] Starting container services...'",
            "export PATH=\"$HOME/.local/bin:/usr/local/bin:$PATH\"",
            "mkdir -p /var/run/sshd /workspace",
        ]
        if jupyter_port:
            setup_parts.append(
                "if command -v jupyter >/dev/null 2>&1; then "
                "nohup jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --allow-root "
                "--ServerApp.token=\"$JUPYTER_TOKEN\" --ServerApp.allow_origin='*' "
                "--notebook-dir=/workspace >/tmp/jupyter.log 2>&1 & "
                "echo '[LabInit] JupyterLab started on :8888'; fi"
            )

        bg_steps: list[str] = []
        if ssh_port:
            bg_steps.append(
                "if ! command -v sshd >/dev/null 2>&1 && command -v apt-get >/dev/null 2>&1; then "
                "echo '[LabInit] Installing openssh-server...'; "
                "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openssh-server curl >/dev/null; "
                "fi; "
                "if command -v sshd >/dev/null 2>&1; then "
                "mkdir -p /var/run/sshd; "
                "if [ -d /etc/ssh/lab_host_keys ]; then "
                "if [ ! -f /etc/ssh/lab_host_keys/ssh_host_ed25519_key ] && command -v ssh-keygen >/dev/null 2>&1; then "
                "ssh-keygen -q -t ed25519 -N '' -f /etc/ssh/lab_host_keys/ssh_host_ed25519_key || true; "
                "fi; "
                "if [ -f /etc/ssh/lab_host_keys/ssh_host_ed25519_key ]; then "
                "cp /etc/ssh/lab_host_keys/ssh_host_ed25519_key /etc/ssh/ssh_host_ed25519_key && "
                "cp /etc/ssh/lab_host_keys/ssh_host_ed25519_key.pub /etc/ssh/ssh_host_ed25519_key.pub && "
                "chmod 600 /etc/ssh/ssh_host_ed25519_key && "
                "chmod 644 /etc/ssh/ssh_host_ed25519_key.pub && "
                "sed -i '/^HostKey /d' /etc/ssh/sshd_config && "
                "echo 'HostKey /etc/ssh/ssh_host_ed25519_key' >> /etc/ssh/sshd_config; "
                "fi; fi; "
                "echo \"root:$SSH_PASSWORD\" | chpasswd; "
                "sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config; "
                "sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config; "
                "/usr/sbin/sshd && echo '[LabInit] sshd ready on :22'; "
                "else echo '[LabInit] sshd unavailable'; fi"
            )
        if jupyter_port:
            bg_steps.append(
                "if ! command -v jupyter >/dev/null 2>&1; then "
                "if ! command -v pip >/dev/null 2>&1 && ! command -v pip3 >/dev/null 2>&1 && command -v apt-get >/dev/null 2>&1; then "
                "echo '[LabInit] Installing python3-pip for JupyterLab...'; "
                "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3-pip >/dev/null || true; "
                "fi; "
                "PIP_BIN=\"\"; "
                "if command -v pip >/dev/null 2>&1; then PIP_BIN=pip; "
                "elif command -v pip3 >/dev/null 2>&1; then PIP_BIN=pip3; fi; "
                "if [ -n \"$PIP_BIN\" ]; then "
                "echo '[LabInit] Installing jupyterlab...'; "
                "$PIP_BIN install -q jupyterlab >/tmp/jupyter-install.log 2>&1 || "
                "$PIP_BIN install --break-system-packages -q jupyterlab >>/tmp/jupyter-install.log 2>&1 || true; "
                "else echo '[LabInit] pip unavailable (cannot auto-install jupyterlab)'; fi; "
                "if command -v jupyter >/dev/null 2>&1; then "
                "nohup jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --allow-root "
                "--ServerApp.token=\"$JUPYTER_TOKEN\" --ServerApp.allow_origin='*' "
                "--notebook-dir=/workspace >/tmp/jupyter.log 2>&1 & "
                "echo '[LabInit] JupyterLab ready on :8888'; "
                "else echo '[LabInit] JupyterLab install failed (check /tmp/jupyter-install.log)'; fi; "
                "fi"
            )
        if codeserver_port:
            bg_steps.append(
                "if ! command -v code-server >/dev/null 2>&1; then "
                "echo '[LabInit] Installing code-server...'; "
                "if ! command -v curl >/dev/null 2>&1 && command -v apt-get >/dev/null 2>&1; then "
                "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl >/dev/null; fi; "
                "curl -fsSL https://code-server.dev/install.sh | sh >/tmp/codeserver-install.log 2>&1 || true; "
                "fi; "
                "if command -v code-server >/dev/null 2>&1; then "
                "PASSWORD=\"$SSH_PASSWORD\" nohup code-server --bind-addr 0.0.0.0:8080 --auth password /workspace >/tmp/codeserver.log 2>&1 & "
                "echo '[LabInit] code-server ready on :8080'; "
                "else echo '[LabInit] code-server install failed (check /tmp/codeserver-install.log)'; fi"
            )

        prefix = " && ".join(setup_parts)
        if bg_steps:
            return f"{prefix} && ( {'; '.join(bg_steps)} ) >>/tmp/lab-init.log 2>&1 & tail -f /tmp/lab-init.log"
        return f"{prefix} && tail -f /tmp/lab-init.log"

    def _create_real_docker_container(
        self,
        name: str,
        username: str,
        image: ImageTemplate,
        payload: ContainerCreate,
        ssh_port: int | None,
        jupyter_port: int | None,
        codeserver_port: int | None,
        extra_port: int | None,
        jupyter_token: str,
        ssh_password: str,
    ) -> str:
        import docker

        assert self._docker_client is not None
        user_workspace = os.path.join(self.settings.host_workspace_root, username, name)
        os.makedirs(user_workspace, exist_ok=True)

        volumes: dict[str, dict[str, str]] = {
            user_workspace: {"bind": "/workspace", "mode": "rw"}
        }
        if ssh_port:
            host_key_dir = os.path.join(
                self.settings.host_workspace_root, ".ssh_host_keys", f"port_{ssh_port}"
            )
            os.makedirs(host_key_dir, exist_ok=True)
            volumes[host_key_dir] = {"bind": "/etc/ssh/lab_host_keys", "mode": "rw"}
        if payload.mount_datasets and os.path.exists(self.settings.host_datasets_root):
            volumes[self.settings.host_datasets_root] = {"bind": "/datasets", "mode": "ro"}

        port_bindings: dict[str, int] = {}
        if ssh_port:
            port_bindings["22/tcp"] = ssh_port
        if jupyter_port:
            port_bindings["8888/tcp"] = jupyter_port
        if codeserver_port:
            port_bindings["8080/tcp"] = codeserver_port
        if extra_port:
            port_bindings["6006/tcp"] = extra_port

        device_requests = []
        if payload.gpu_mode != "none":
            device_requests.append(
                docker.types.DeviceRequest(count=-1, capabilities=[["gpu"]])
            )

        startup_cmd = self.build_startup_command(
            ssh_port=ssh_port,
            jupyter_port=jupyter_port,
            codeserver_port=codeserver_port,
        )

        try:
            container = self._docker_client.containers.run(
                image=image.docker_image,
                name=name,
                detach=True,
                nano_cpus=int(payload.cpu_limit * 1_000_000_000),
                mem_limit=f"{payload.ram_limit_gb}g",
                shm_size=f"{payload.shm_size_gb}g",
                ports=port_bindings,
                volumes=volumes,
                device_requests=device_requests,
                environment={
                    "JUPYTER_TOKEN": jupyter_token,
                    "SSH_PASSWORD": ssh_password,
                    "LAB_USER": username,
                },
                restart_policy={"Name": "unless-stopped"},
                command=["/bin/sh", "-c", startup_cmd],
            )
            return container.id[:12]
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"Docker 建立容器失敗：{exc}",
            ) from exc

    def reconcile_containers(self, db: Session) -> dict[str, int]:
        """Synchronize SQLite container statuses against actual Docker Engine state."""
        if self.get_mode() != "real" or not self._docker_client:
            return {"checked": 0, "updated": 0, "missing": 0}

        try:
            docker_list = self._docker_client.containers.list(all=True)
        except Exception:
            return {"checked": 0, "updated": 0, "missing": 0}

        by_id: dict[str, object] = {}
        by_name: dict[str, object] = {}
        for dc in docker_list:
            short_id = getattr(dc, "id", "")[:12]
            if short_id:
                by_id[short_id] = dc
            name = getattr(dc, "name", "")
            if name:
                by_name[name] = dc

        instances = db.query(ContainerInstance).all()
        updated = 0
        missing = 0
        for inst in instances:
            dc = by_id.get(inst.container_id) or by_name.get(inst.name)
            if dc is None:
                if inst.status != "missing":
                    inst.status = "missing"
                    updated += 1
                missing += 1
                continue

            short_id = getattr(dc, "id", "")[:12]
            if short_id and inst.container_id != short_id:
                inst.container_id = short_id
                updated += 1

            raw_status = getattr(dc, "status", "exited")
            if raw_status == "running":
                target_status = "running"
            elif raw_status == "restarting":
                target_status = "restarting"
            else:
                target_status = "stopped"

            if inst.status != target_status:
                inst.status = target_status
                if target_status == "running" and inst.last_started_at is None:
                    inst.last_started_at = datetime.now(timezone.utc)
                updated += 1

        if updated > 0:
            db.commit()
        self._last_reconcile_at = time.monotonic()
        return {"checked": len(instances), "updated": updated, "missing": missing}

    def reconcile_if_needed(self, db: Session, min_interval_sec: float = 5.0) -> None:
        if self.get_mode() != "real" or not self._docker_client:
            return
        if time.monotonic() - self._last_reconcile_at >= min_interval_sec:
            self.reconcile_containers(db)

    def start_container(self, db: Session, instance: ContainerInstance) -> ContainerInstance:
        if instance.status == "missing":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="找不到宿主機對應的 Docker 容器（可能已被手動刪除），請移除紀錄後重新建立",
            )
        if instance.status == "running":
            return instance

        self._check_storage_enforcement(db, instance.owner, instance=instance)
        self.check_gpu_conflict(db, instance.gpu_mode, exclude_container_id=instance.id)
        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.start()
            except Exception as exc:
                if "NotFound" in type(exc).__name__ or "404" in str(exc):
                    instance.status = "missing"
                    db.commit()
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="找不到宿主機對應的 Docker 容器（可能已被手動刪除），請移除紀錄後重新建立",
                    ) from exc
                raise HTTPException(status_code=500, detail=f"Docker 啟動容器失敗：{exc}") from exc

        instance.status = "running"
        instance.last_started_at = datetime.now(timezone.utc)
        instance.gpu_idle_since = None
        db.commit()
        db.refresh(instance)
        return instance

    def stop_container(self, db: Session, instance: ContainerInstance) -> ContainerInstance:
        if instance.status == "stopped":
            return instance
        if instance.status == "missing":
            return instance

        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.stop(timeout=10)
            except Exception as exc:
                if "NotFound" in type(exc).__name__ or "404" in str(exc):
                    instance.status = "missing"
                    db.commit()
                    db.refresh(instance)
                    return instance
                raise HTTPException(status_code=500, detail=f"Docker 停止容器失敗：{exc}") from exc

        instance.status = "stopped"
        instance.gpu_idle_since = None
        db.commit()
        db.refresh(instance)
        return instance

    def restart_container(self, db: Session, instance: ContainerInstance) -> ContainerInstance:
        if instance.status == "missing":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="找不到宿主機對應的 Docker 容器（可能已被手動刪除），請移除紀錄後重新建立",
            )
        self._check_storage_enforcement(db, instance.owner, instance=instance)
        self.check_gpu_conflict(db, instance.gpu_mode, exclude_container_id=instance.id)
        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.restart(timeout=10)
            except Exception as exc:
                if "NotFound" in type(exc).__name__ or "404" in str(exc):
                    instance.status = "missing"
                    db.commit()
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="找不到宿主機對應的 Docker 容器（可能已被手動刪除），請移除紀錄後重新建立",
                    ) from exc
                raise HTTPException(status_code=500, detail=f"Docker 重啟容器失敗：{exc}") from exc

        instance.status = "running"
        instance.last_started_at = datetime.now(timezone.utc)
        instance.gpu_idle_since = None
        db.commit()
        db.refresh(instance)
        return instance

    def update_container(
        self, db: Session, instance: ContainerInstance, payload: ContainerUpdate
    ) -> ContainerInstance:
        """Update container resource limits and live-apply CPU/RAM changes via Docker Engine."""
        new_cpu = payload.cpu_limit if payload.cpu_limit is not None else instance.cpu_limit
        new_ram = payload.ram_limit_gb if payload.ram_limit_gb is not None else instance.ram_limit_gb
        new_storage = (
            payload.storage_quota_gb
            if payload.storage_quota_gb is not None
            else instance.storage_quota_gb
        )
        new_gpu = payload.gpu_mode if payload.gpu_mode is not None else instance.gpu_mode
        new_notes = payload.notes if payload.notes is not None else instance.notes

        self._validate_resource_limits(
            db=db,
            user=instance.owner,
            cpu_limit=new_cpu,
            ram_limit_gb=new_ram,
            storage_quota_gb=new_storage,
            gpu_mode=new_gpu,
            exclude_container_id=instance.id,
        )

        if self.get_mode() == "real" and (instance.gpu_mode == "none") != (new_gpu == "none"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Docker 無法線上切換「無 GPU」與「有 GPU」硬體掛載，請先移除容器後重新建立",
            )

        if instance.status == "running" and new_gpu != instance.gpu_mode:
            self.check_gpu_conflict(db, new_gpu, exclude_container_id=instance.id)

        if (
            self.get_mode() == "real"
            and self._docker_client
            and (new_cpu != instance.cpu_limit or new_ram != instance.ram_limit_gb)
        ):
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.update(
                    nano_cpus=int(new_cpu * 1_000_000_000),
                    mem_limit=f"{new_ram}g",
                    memswap_limit=f"{new_ram * 2}g",
                )
            except Exception as exc:
                raise HTTPException(
                    status_code=500, detail=f"Docker 更新容器資源上限失敗：{exc}"
                ) from exc

        instance.cpu_limit = new_cpu
        instance.ram_limit_gb = new_ram
        instance.storage_quota_gb = new_storage
        instance.gpu_mode = new_gpu
        instance.notes = new_notes
        db.commit()
        db.refresh(instance)
        return instance

    def delete_container(self, db: Session, instance: ContainerInstance) -> None:
        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.remove(force=True)
            except Exception:
                pass
        db.delete(instance)
        db.commit()

    def get_logs(self, instance: ContainerInstance, tail: int = 120) -> str:
        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                return c.logs(tail=tail).decode("utf-8", errors="replace")
            except Exception as exc:
                return f"[Error reading Docker logs] {exc}"

        started = instance.last_started_at.isoformat() if instance.last_started_at else "N/A"
        lines = [
            f"[LabWorkstation] Container '{instance.name}' ({instance.container_id}) - Mode: simulation",
            f"[Init] Image: {instance.image.docker_image}",
            f"[Init] Limits: CPU={instance.cpu_limit} cores, RAM={instance.ram_limit_gb}GB, SHM={instance.shm_size_gb}GB, GPU={instance.gpu_mode}",
            f"[Mount] /workspace -> {self.settings.host_workspace_root}/{instance.owner.username}/{instance.name} (rw)",
        ]
        if instance.mount_datasets:
            lines.append(f"[Mount] /datasets -> {self.settings.host_datasets_root} (ro)")
        if instance.ssh_port:
            lines.append(f"[Service] sshd listening on port 22 -> host:{instance.ssh_port}")
        if instance.jupyter_port:
            lines.append(
                f"[Service] JupyterLab running at http://0.0.0.0:8888/?token={instance.jupyter_token} -> host:{instance.jupyter_port}"
            )
        if instance.codeserver_port:
            lines.append(f"[Service] code-server running on port 8080 -> host:{instance.codeserver_port}")
        lines.append(f"[Status] Current state: {instance.status} (last_started_at={started})")
        return "\n".join(lines)

    def get_live_docker_container(self, instance: ContainerInstance):
        if self.get_mode() != "real" or not self._docker_client:
            return None
        try:
            return self._docker_client.containers.get(instance.container_id)
        except Exception:
            return None

    def _read_container_gpu_vram_mb(self, short_container_id: str) -> int:
        try:
            import pynvml

            pynvml.nvmlInit()
            count = pynvml.nvmlDeviceGetCount()
            total_mb = 0
            for idx in range(count):
                handle = pynvml.nvmlDeviceGetHandleByIndex(idx)
                for proc in pynvml.nvmlDeviceGetComputeRunningProcesses(handle):
                    cgroup_path = f"/proc/{proc.pid}/cgroup"
                    try:
                        with open(cgroup_path, "r", encoding="utf-8") as fh:
                            if short_container_id in fh.read():
                                total_mb += int((proc.usedGpuMemory or 0) / (1024 * 1024))
                    except OSError:
                        continue
            return total_mb
        except Exception:
            return 0

    def get_container_stats(self, instance: ContainerInstance) -> ContainerStatsOut:
        """Return instantaneous CPU, RAM, network I/O, PIDs, and GPU VRAM metrics for a single container."""
        now = datetime.now(timezone.utc)
        mode: str = "real" if self.get_mode() == "real" else "simulation"

        if instance.status != "running":
            return ContainerStatsOut(
                container_id=instance.id,
                container_name=instance.name,
                mode="real" if mode == "real" else "simulation",
                status=instance.status,
                cpu_percent=0.0,
                cpu_limit=instance.cpu_limit,
                ram_used_gb=0.0,
                ram_limit_gb=instance.ram_limit_gb,
                ram_percent=0.0,
                gpu_vram_used_mb=0,
                net_rx_mb=0.0,
                net_tx_mb=0.0,
                pids=0,
                timestamp=now,
            )

        if mode == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                raw = c.stats(stream=False)

                cpu_stats = raw.get("cpu_stats") or {}
                precpu = raw.get("precpu_stats") or {}
                cpu_delta = (cpu_stats.get("cpu_usage") or {}).get("total_usage", 0) - (
                    (precpu.get("cpu_usage") or {}).get("total_usage", 0)
                )
                sys_delta = cpu_stats.get("system_cpu_usage", 0) - precpu.get("system_cpu_usage", 0)
                online_cpus = cpu_stats.get("online_cpus") or len(
                    (cpu_stats.get("cpu_usage") or {}).get("percpu_usage") or []
                ) or 1
                cpu_percent = 0.0
                if sys_delta > 0 and cpu_delta > 0:
                    host_pct = (cpu_delta / sys_delta) * online_cpus * 100.0
                    # Express relative to container's assigned CPU quota (capped sensibly for spikes)
                    cpu_percent = round(min(100.0, (host_pct / max(instance.cpu_limit * 100.0, 1.0)) * 100.0), 1)

                mem_stats = raw.get("memory_stats") or {}
                mem_details = mem_stats.get("stats") or {}
                cache_bytes = mem_details.get("inactive_file") or mem_details.get("cache") or 0
                mem_used_bytes = max(0, (mem_stats.get("usage") or 0) - cache_bytes)
                ram_used_gb = round(mem_used_bytes / (1024**3), 2)
                ram_percent = round(
                    min(100.0, (ram_used_gb / max(float(instance.ram_limit_gb), 0.1)) * 100.0), 1
                )

                networks = raw.get("networks") or {}
                rx_bytes = sum((v or {}).get("rx_bytes", 0) for v in networks.values())
                tx_bytes = sum((v or {}).get("tx_bytes", 0) for v in networks.values())
                pids = int((raw.get("pids_stats") or {}).get("current") or 0)
                gpu_vram_mb = (
                    self._read_container_gpu_vram_mb(instance.container_id)
                    if instance.gpu_mode != "none"
                    else 0
                )

                return ContainerStatsOut(
                    container_id=instance.id,
                    container_name=instance.name,
                    mode="real",
                    status=instance.status,
                    cpu_percent=cpu_percent,
                    cpu_limit=instance.cpu_limit,
                    ram_used_gb=ram_used_gb,
                    ram_limit_gb=instance.ram_limit_gb,
                    ram_percent=ram_percent,
                    gpu_vram_used_mb=gpu_vram_mb,
                    net_rx_mb=round(rx_bytes / (1024**2), 2),
                    net_tx_mb=round(tx_bytes / (1024**2), 2),
                    pids=pids,
                    timestamp=now,
                )
            except Exception:
                pass

        # Simulation mode smooth telemetry curve
        t = time.time() + instance.id * 1.7
        cpu_base = 52.0 if instance.gpu_mode == "exclusive" else 28.0
        cpu_pct = round(min(98.0, max(3.0, cpu_base + 14.0 * math.sin(t / 3.0))), 1)
        ram_ratio = min(0.88, max(0.18, 0.42 + 0.08 * math.cos(t / 5.0)))
        ram_used = round(instance.ram_limit_gb * ram_ratio, 2)
        ram_pct = round((ram_used / max(instance.ram_limit_gb, 1)) * 100.0, 1)
        vram = (
            14800 if instance.gpu_mode == "exclusive" else 4200 if instance.gpu_mode == "shared" else 0
        )
        return ContainerStatsOut(
            container_id=instance.id,
            container_name=instance.name,
            mode="simulation",
            status=instance.status,
            cpu_percent=cpu_pct,
            cpu_limit=instance.cpu_limit,
            ram_used_gb=ram_used,
            ram_limit_gb=instance.ram_limit_gb,
            ram_percent=ram_pct,
            gpu_vram_used_mb=vram,
            net_rx_mb=round(120.4 + (t % 300) * 0.15, 2),
            net_tx_mb=round(28.1 + (t % 300) * 0.04, 2),
            pids=14 + (instance.id % 6),
            timestamp=now,
        )

    def image_exists(self, docker_image: str) -> bool:
        if self.get_mode() != "real" or not self._docker_client:
            return True
        try:
            self._docker_client.images.get(docker_image)
            return True
        except Exception:
            return False

    def get_image_size_gb(self, docker_image: str) -> float | None:
        if self.get_mode() != "real" or not self._docker_client:
            return None
        try:
            img = self._docker_client.images.get(docker_image)
            return round((img.attrs.get("Size") or 0) / (1024**3), 2)
        except Exception:
            return None

    def list_host_images(self) -> list[dict]:
        if self.get_mode() != "real" or not self._docker_client:
            return []
        results: list[dict] = []
        seen_tags: set[str] = set()
        for img in self._docker_client.images.list():
            size_gb = round((img.attrs.get("Size") or 0) / (1024**3), 2)
            for tag in img.tags or []:
                if tag == "<none>:<none>" or tag in seen_tags:
                    continue
                seen_tags.add(tag)
                results.append({"docker_image": tag, "size_gb": size_gb})
        return results

    def get_host_image_stats(self, fallback_count: int) -> tuple[int, float]:
        if self.get_mode() != "real" or not self._docker_client:
            return fallback_count, 0.0
        imgs = self._docker_client.images.list()
        total_bytes = sum((img.attrs.get("Size") or 0) for img in imgs)
        return len(imgs), round(total_bytes / (1024**3), 1)

    def get_host_image_usage_map(self) -> dict[str, list[str]]:
        if self.get_mode() != "real" or not self._docker_client:
            return {}
        usage: dict[str, list[str]] = {}
        try:
            for c in self._docker_client.containers.list(all=True):
                cname = c.name
                tags: set[str] = set()
                cfg_img = (c.attrs.get("Config") or {}).get("Image")
                if cfg_img:
                    tags.add(cfg_img)
                try:
                    for t in c.image.tags or []:
                        tags.add(t)
                except Exception:
                    pass
                for tag in tags:
                    usage.setdefault(tag, [])
                    if cname not in usage[tag]:
                        usage[tag].append(cname)
        except Exception:
            pass
        return usage

    def remove_host_image(self, docker_image: str) -> None:
        if self.get_mode() != "real" or not self._docker_client:
            return
        usage = self.get_host_image_usage_map().get(docker_image, [])
        if usage:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"無法刪除映像檔「{docker_image}」：目前仍有容器正在使用（{', '.join(usage)}），請先停止並移除對應容器。",
            )
        try:
            self._docker_client.images.remove(image=docker_image, force=False)
        except Exception as exc:
            err_msg = str(exc)
            if "No such image" in err_msg or "404" in err_msg:
                return
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"無法從伺服器刪除映像檔「{docker_image}」（仍有容器正在使用）：{err_msg}",
            ) from exc

    def get_image_pull_state(self, docker_image: str, is_pulled: bool) -> dict:
        if docker_image in self._pulling_images:
            return {
                "pull_status": "pulling",
                "pull_progress": self._pull_progress.get(docker_image, "正在連線 Registry 準備拉取映像檔..."),
                "pull_percent": self._pull_percent.get(docker_image),
                "pull_error": None,
            }
        if docker_image in self._pull_errors:
            return {
                "pull_status": "error",
                "pull_progress": "",
                "pull_percent": None,
                "pull_error": self._pull_errors[docker_image],
            }
        if is_pulled:
            return {
                "pull_status": "ready",
                "pull_progress": "已就緒",
                "pull_percent": 100.0,
                "pull_error": None,
            }
        return {
            "pull_status": "idle",
            "pull_progress": "",
            "pull_percent": None,
            "pull_error": None,
        }

    def _split_image_tag(self, docker_image: str) -> tuple[str, str]:
        last_slash = docker_image.rfind("/")
        last_colon = docker_image.rfind(":")
        if last_colon > last_slash:
            return docker_image[:last_colon], docker_image[last_colon + 1 :]
        return docker_image, "latest"

    def pull_image(self, docker_image: str) -> bool:
        if self.get_mode() != "real" or not self._docker_client:
            return True
        if docker_image in self._pulling_images:
            return False

        self._pull_errors.pop(docker_image, None)
        self._pull_progress[docker_image] = "正在連線 Registry 開始下載..."
        self._pull_percent[docker_image] = 0.0
        self._pulling_images.add(docker_image)

        def _worker() -> None:
            layers_current: dict[str, int] = {}
            layers_total: dict[str, int] = {}
            done_layers: set[str] = set()
            try:
                assert self._docker_client is not None
                repo, tag = self._split_image_tag(docker_image)
                for event in self._docker_client.api.pull(repo, tag=tag, stream=True, decode=True):
                    if "error" in event:
                        raise RuntimeError(event["error"])
                    layer_id = event.get("id")
                    status_text = event.get("status", "")
                    detail = event.get("progressDetail") or {}

                    if layer_id:
                        if status_text in ("Pull complete", "Already exists"):
                            done_layers.add(layer_id)
                            if layer_id in layers_total:
                                layers_current[layer_id] = layers_total[layer_id]
                        elif "total" in detail and detail["total"]:
                            layers_total[layer_id] = int(detail["total"])
                            layers_current[layer_id] = int(detail.get("current", 0))

                    total_bytes = sum(layers_total.values())
                    current_bytes = sum(layers_current.values())
                    if total_bytes > 0:
                        pct = round(min(99.0, (current_bytes / total_bytes) * 100), 1)
                        cur_gb = current_bytes / (1024**3)
                        tot_gb = total_bytes / (1024**3)
                        self._pull_percent[docker_image] = pct
                        self._pull_progress[docker_image] = (
                            f"{status_text or '處理中'} · {cur_gb:.2f} / {tot_gb:.2f} GB ({pct}%)"
                        )
                    elif status_text:
                        self._pull_progress[docker_image] = f"{status_text} ({len(done_layers)} 層完成)"
            except Exception as exc:
                self._pull_errors[docker_image] = str(exc)
            finally:
                self._pulling_images.discard(docker_image)
                self._pull_progress.pop(docker_image, None)
                self._pull_percent.pop(docker_image, None)

        threading.Thread(target=_worker, daemon=True).start()
        return False

    def get_image_build_logs(self, docker_image: str) -> list[str]:
        return list(self._build_logs.get(docker_image, []))

    def build_image(self, docker_image: str, dockerfile_content: str) -> bool:
        clean_df = dockerfile_content.strip()
        if not clean_df:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT
                if hasattr(status, "HTTP_422_UNPROCESSABLE_CONTENT")
                else status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Dockerfile 內容不可為空白",
            )
        if self.get_mode() != "real" or not self._docker_client:
            self._build_logs[docker_image] = [
                f"[SimBuild] 讀取自訂 Dockerfile（{len(clean_df.splitlines())} 行）",
                f"[SimBuild] Successfully built & tagged {docker_image}",
            ]
            return True
        if docker_image in self._pulling_images:
            return False

        self._pull_errors.pop(docker_image, None)
        self._pull_progress[docker_image] = "正在準備 Dockerfile 建置環境..."
        self._pull_percent[docker_image] = 0.0
        self._build_logs[docker_image] = []
        self._pulling_images.add(docker_image)

        def _worker() -> None:
            step_re = re.compile(r"Step\s+(\d+)/(\d+)\s*:(.*)", re.IGNORECASE)
            ansi_re = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
            try:
                assert self._docker_client is not None
                payload_bytes = (clean_df + "\n").encode("utf-8")
                tar_buf = io.BytesIO()
                with tarfile.open(fileobj=tar_buf, mode="w") as tar:
                    info = tarfile.TarInfo(name="Dockerfile")
                    info.size = len(payload_bytes)
                    tar.addfile(info, io.BytesIO(payload_bytes))
                tar_buf.seek(0)

                logs = self._build_logs.setdefault(docker_image, [])
                for event in self._docker_client.api.build(
                    fileobj=tar_buf,
                    custom_context=True,
                    tag=docker_image,
                    rm=True,
                    forcerm=True,
                    decode=True,
                ):
                    if "error" in event or "errorDetail" in event:
                        err_msg = (
                            (event.get("errorDetail") or {}).get("message")
                            or event.get("error")
                            or "Docker build failed"
                        )
                        logs.append(f"[ERROR] {ansi_re.sub('', err_msg)}")
                        raise RuntimeError(err_msg)
                    stream_line = event.get("stream")
                    if isinstance(stream_line, str):
                        for raw_line in stream_line.replace("\r", "\n").splitlines():
                            clean_line = ansi_re.sub("", raw_line).strip()
                            if not clean_line:
                                continue
                            logs.append(clean_line)
                            if len(logs) > 250:
                                del logs[: len(logs) - 250]
                            m = step_re.match(clean_line)
                            if m:
                                cur_step, total_steps = int(m.group(1)), int(m.group(2))
                                pct = round(min(98.0, (cur_step / max(1, total_steps)) * 100), 1)
                                self._pull_percent[docker_image] = pct
                                self._pull_progress[docker_image] = (
                                    f"Step {cur_step}/{total_steps}: {m.group(3).strip()[:60]}"
                                )
                            else:
                                self._pull_progress[docker_image] = clean_line[:90]

                # Reclaim untagged <none> images left behind when overwriting the same tag
                try:
                    pruned = self._docker_client.images.prune(filters={"dangling": True})
                    reclaimed_mb = round((pruned.get("SpaceReclaimed") or 0) / (1024 * 1024), 1)
                    if reclaimed_mb > 0:
                        logs.append(
                            f"[LabBuild] 已自動清理覆寫產生的懸空映像檔 (<none>)，釋放 {reclaimed_mb} MB"
                        )
                except Exception:
                    pass
            except Exception as exc:
                self._pull_errors[docker_image] = str(exc)
            finally:
                self._pulling_images.discard(docker_image)
                self._pull_progress.pop(docker_image, None)
                self._pull_percent.pop(docker_image, None)

        threading.Thread(target=_worker, daemon=True).start()
        return False

    def _read_proc_listening_ports(self, pid: int) -> set[int] | None:
        """Read listening TCP ports directly from /proc/<pid>/net/tcp* (requires pid=host)."""
        if pid <= 0:
            return None
        ports: set[int] = set()
        read_any = False
        for table in ("tcp", "tcp6"):
            path = f"/proc/{pid}/net/{table}"
            if not os.path.exists(path):
                continue
            try:
                with open(path, encoding="utf-8") as fp:
                    lines = fp.readlines()[1:]
                read_any = True
                for line in lines:
                    cols = line.split()
                    if len(cols) >= 4 and cols[3] == "0A":
                        _, port_hex = cols[1].split(":", 1)
                        ports.add(int(port_hex, 16))
            except OSError:
                continue
        return ports if read_any else None

    def _tcp_port_open(self, host: str, port: int, timeout: float = 0.15) -> bool:
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return True
        except OSError:
            return False

    def probe_container_services(self, instance: ContainerInstance) -> tuple[bool, bool, bool]:
        """Check whether sshd (:22), JupyterLab (:8888), and code-server (:8080) are listening."""
        if instance.status != "running":
            return False, False, False

        if self.get_mode() != "real" or not self._docker_client:
            return (
                bool(instance.ssh_port),
                bool(instance.jupyter_port),
                bool(instance.codeserver_port),
            )

        try:
            c = self._docker_client.containers.get(instance.container_id)
            attrs = getattr(c, "attrs", {}) or {}
            pid = int((attrs.get("State") or {}).get("Pid") or 0)
            listening = self._read_proc_listening_ports(pid)
            if listening is not None:
                return (
                    bool(instance.ssh_port) and 22 in listening,
                    bool(instance.jupyter_port) and 8888 in listening,
                    bool(instance.codeserver_port) and 8080 in listening,
                )

            net_settings = attrs.get("NetworkSettings") or {}
            target_ip = net_settings.get("IPAddress") or ""
            if target_ip:
                return (
                    bool(instance.ssh_port) and self._tcp_port_open(target_ip, 22),
                    bool(instance.jupyter_port) and self._tcp_port_open(target_ip, 8888),
                    bool(instance.codeserver_port) and self._tcp_port_open(target_ip, 8080),
                )
        except Exception:
            return False, False, False

        return (
            bool(instance.ssh_port) and self._tcp_port_open("127.0.0.1", instance.ssh_port),
            bool(instance.jupyter_port) and self._tcp_port_open("127.0.0.1", instance.jupyter_port),
            bool(instance.codeserver_port) and self._tcp_port_open("127.0.0.1", instance.codeserver_port),
        )

    def to_schema(self, instance: ContainerInstance) -> ContainerOut:
        host = self.settings.host_public_address
        ssh_cmd = f"ssh -p {instance.ssh_port} root@{host}" if instance.ssh_port else None
        jupyter_url = (
            f"http://{host}:{instance.jupyter_port}/?token={instance.jupyter_token}"
            if instance.jupyter_port
            else None
        )
        codeserver_url = f"http://{host}:{instance.codeserver_port}" if instance.codeserver_port else None
        tensorboard_url = f"http://{host}:{instance.extra_port}" if instance.extra_port else None

        ssh_ready, jupyter_ready, codeserver_ready = self.probe_container_services(instance)
        services_ready = (
            instance.status == "running"
            and (not instance.ssh_port or ssh_ready)
            and (not instance.jupyter_port or jupyter_ready)
            and (not instance.codeserver_port or codeserver_ready)
        )

        gpu_idle_minutes = 0
        if instance.status == "running" and instance.gpu_mode == "exclusive" and instance.gpu_idle_since:
            idle_since = instance.gpu_idle_since
            if idle_since.tzinfo is None:
                idle_since = idle_since.replace(tzinfo=timezone.utc)
            gpu_idle_minutes = max(0, int((datetime.now(timezone.utc) - idle_since).total_seconds() // 60))
        warn_threshold = self.settings.gpu_idle_warn_minutes
        gpu_idle_warning = warn_threshold > 0 and gpu_idle_minutes >= warn_threshold

        mode = "real" if self.get_mode() == "real" else "simulation"
        return ContainerOut(
            id=instance.id,
            container_id=instance.container_id,
            name=instance.name,
            user_id=instance.user_id,
            owner_username=instance.owner.username,
            owner_display_name=instance.owner.display_name,
            image_id=instance.image_id,
            image_name=instance.image.name,
            docker_image=instance.image.docker_image,
            mode=mode,
            cpu_limit=instance.cpu_limit,
            ram_limit_gb=instance.ram_limit_gb,
            shm_size_gb=instance.shm_size_gb,
            storage_quota_gb=instance.storage_quota_gb,
            storage_used_gb=storage_service.get_container_storage_gb(
                instance.owner.username, instance.name
            ),
            gpu_mode=instance.gpu_mode,  # type: ignore[arg-type]
            mount_datasets=instance.mount_datasets,
            ssh_port=instance.ssh_port,
            jupyter_port=instance.jupyter_port,
            codeserver_port=instance.codeserver_port,
            extra_port=instance.extra_port,
            status=instance.status,
            notes=instance.notes,
            gpu_idle_minutes=gpu_idle_minutes,
            gpu_idle_warning=gpu_idle_warning,
            gpu_auto_stop_minutes=self.settings.gpu_idle_auto_stop_minutes,
            last_started_at=instance.last_started_at,
            created_at=instance.created_at,
            connections=ContainerConnectionInfo(
                ssh_command=ssh_cmd,
                ssh_password=instance.ssh_password or "",
                jupyter_url=jupyter_url,
                codeserver_url=codeserver_url,
                tensorboard_url=tensorboard_url,
                jupyter_token=instance.jupyter_token,
                workspace_path=f"{self.settings.host_workspace_root}/{instance.owner.username}/{instance.name}",
                datasets_path=self.settings.host_datasets_root if instance.mount_datasets else None,
                ssh_ready=ssh_ready,
                jupyter_ready=jupyter_ready,
                codeserver_ready=codeserver_ready,
                services_ready=services_ready,
            ),
        )


container_manager = ContainerManager()
