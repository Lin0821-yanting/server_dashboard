from datetime import datetime, timezone
import os
import secrets
import socket
import threading
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import ContainerInstance, ImageTemplate, User
from ..schemas import ContainerConnectionInfo, ContainerCreate, ContainerOut, ContainerUpdate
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

        allocated: list[int] = []
        for candidate in range(self.settings.port_range_start, self.settings.port_range_end + 1):
            if candidate in used_ports or candidate in allocated:
                continue
            if self._is_port_free_on_host(candidate):
                allocated.append(candidate)
                if len(allocated) == count:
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
        user: User,
        cpu_limit: float,
        ram_limit_gb: int,
        storage_quota_gb: int,
        gpu_mode: str,
    ) -> None:
        """Ensure requested container resources stay within the owner's account quotas."""
        if cpu_limit > user.max_cpu_cores:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"CPU 配額 ({cpu_limit}) 超過使用者上限 ({user.max_cpu_cores} cores)",
            )
        if ram_limit_gb > user.max_ram_gb:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"RAM 配額 ({ram_limit_gb} GB) 超過使用者上限 ({user.max_ram_gb} GB)",
            )
        if storage_quota_gb > user.max_storage_gb:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"儲存配額 ({storage_quota_gb} GB) 超過使用者上限 ({user.max_storage_gb} GB)",
            )
        if gpu_mode != "none" and not user.allow_gpu:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="該使用者目前未被授權使用 GPU 資源",
            )

    def validate_user_quotas(self, user: User, payload: ContainerCreate) -> None:
        self._validate_resource_limits(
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

        self.validate_user_quotas(user, payload)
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
        if jupyter_port:
            bg_steps.append(
                "if ! command -v jupyter >/dev/null 2>&1 && command -v pip >/dev/null 2>&1; then "
                "echo '[LabInit] Installing jupyterlab...'; "
                "pip install -q jupyterlab >/tmp/jupyter-install.log 2>&1 || true; "
                "if command -v jupyter >/dev/null 2>&1; then "
                "nohup jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --allow-root "
                "--ServerApp.token=\"$JUPYTER_TOKEN\" --ServerApp.allow_origin='*' "
                "--notebook-dir=/workspace >/tmp/jupyter.log 2>&1 & "
                "echo '[LabInit] JupyterLab ready on :8888'; fi; fi"
            )
        if ssh_port:
            bg_steps.append(
                "if ! command -v sshd >/dev/null 2>&1 && command -v apt-get >/dev/null 2>&1; then "
                "echo '[LabInit] Installing openssh-server...'; "
                "apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq openssh-server curl >/dev/null; "
                "fi; "
                "if command -v sshd >/dev/null 2>&1; then "
                "mkdir -p /var/run/sshd; "
                "echo \"root:$SSH_PASSWORD\" | chpasswd; "
                "sed -i 's/#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config; "
                "sed -i 's/#*PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config; "
                "/usr/sbin/sshd && echo '[LabInit] sshd ready on :22'; "
                "else echo '[LabInit] sshd unavailable'; fi"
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

    def start_container(self, db: Session, instance: ContainerInstance) -> ContainerInstance:
        if instance.status == "running":
            return instance

        self.check_gpu_conflict(db, instance.gpu_mode, exclude_container_id=instance.id)
        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.start()
            except Exception as exc:
                raise HTTPException(status_code=500, detail=f"Docker 啟動容器失敗：{exc}") from exc

        instance.status = "running"
        instance.last_started_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(instance)
        return instance

    def stop_container(self, db: Session, instance: ContainerInstance) -> ContainerInstance:
        if instance.status == "stopped":
            return instance

        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.stop(timeout=10)
            except Exception as exc:
                raise HTTPException(status_code=500, detail=f"Docker 停止容器失敗：{exc}") from exc

        instance.status = "stopped"
        db.commit()
        db.refresh(instance)
        return instance

    def restart_container(self, db: Session, instance: ContainerInstance) -> ContainerInstance:
        self.check_gpu_conflict(db, instance.gpu_mode, exclude_container_id=instance.id)
        if self.get_mode() == "real" and self._docker_client:
            try:
                c = self._docker_client.containers.get(instance.container_id)
                c.restart(timeout=10)
            except Exception as exc:
                raise HTTPException(status_code=500, detail=f"Docker 重啟容器失敗：{exc}") from exc

        instance.status = "running"
        instance.last_started_at = datetime.now(timezone.utc)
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
            user=instance.owner,
            cpu_limit=new_cpu,
            ram_limit_gb=new_ram,
            storage_quota_gb=new_storage,
            gpu_mode=new_gpu,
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
            ),
        )


container_manager = ContainerManager()
