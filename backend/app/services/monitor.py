from datetime import datetime, timedelta, timezone
import math
import time
import psutil
from sqlalchemy.orm import Session

from ..config import get_settings
from ..models import ContainerInstance, MetricSample
from ..schemas import (
    ActiveContainerBrief,
    CpuStatus,
    DiskStatus,
    GpuProcessInfo,
    GpuStatus,
    MemoryStatus,
    MetricHistoryOut,
    MetricPointOut,
    WorkstationStatus,
)
from .container_mgr import container_manager
from .storage import storage_service

_START_TIME = time.time()


class ResourceMonitor:
    def __init__(self) -> None:
        self.settings = get_settings()
        self._nvml_ready = False
        self._nvml_checked = False

    def _ensure_nvml(self) -> bool:
        if self._nvml_checked:
            return self._nvml_ready
        self._nvml_checked = True
        if self.settings.docker_mode.lower() == "simulation":
            self._nvml_ready = False
            return False
        try:
            import pynvml

            pynvml.nvmlInit()
            if pynvml.nvmlDeviceGetCount() > 0:
                self._nvml_ready = True
        except Exception:
            self._nvml_ready = False
        return self._nvml_ready

    def _read_cpu_temp(self) -> float | None:
        try:
            temps = psutil.sensors_temperatures()
            if not temps:
                return None
            for key in ("coretemp", "k10temp", "cpu_thermal"):
                if key in temps and temps[key]:
                    return round(temps[key][0].current, 1)
            first_group = next(iter(temps.values()))
            if first_group:
                return round(first_group[0].current, 1)
        except Exception:
            return None
        return None

    def _estimate_container_vram(self, container: ContainerInstance) -> int:
        if container.gpu_mode == "none":
            return 0
        if container.gpu_mode == "exclusive":
            return 14800
        return 4200

    def _read_real_gpus(self, running_containers: list[ContainerInstance]) -> list[GpuStatus]:
        import pynvml

        gpus: list[GpuStatus] = []
        count = pynvml.nvmlDeviceGetCount()
        for idx in range(count):
            handle = pynvml.nvmlDeviceGetHandleByIndex(idx)
            raw_name = pynvml.nvmlDeviceGetName(handle)
            name = raw_name.decode("utf-8") if isinstance(raw_name, bytes) else str(raw_name)
            util = pynvml.nvmlDeviceGetUtilizationRates(handle)
            mem = pynvml.nvmlDeviceGetMemoryInfo(handle)
            temp = None
            power_draw = None
            power_limit = None
            try:
                temp = float(pynvml.nvmlDeviceGetTemperature(handle, pynvml.NVML_TEMPERATURE_GPU))
            except Exception:
                pass
            try:
                power_draw = round(pynvml.nvmlDeviceGetPowerUsage(handle) / 1000.0, 1)
                power_limit = round(pynvml.nvmlDeviceGetEnforcedPowerLimit(handle) / 1000.0, 1)
            except Exception:
                pass

            processes: list[GpuProcessInfo] = []
            try:
                procs = pynvml.nvmlDeviceGetComputeRunningProcesses(handle)
                for proc in procs:
                    pname = "python"
                    try:
                        pname = psutil.Process(proc.pid).name()
                    except Exception:
                        pass
                    vram_mb = int((proc.usedGpuMemory or 0) / (1024 * 1024))
                    matched = self._match_pid_to_container(proc.pid, running_containers)
                    processes.append(
                        GpuProcessInfo(
                            pid=proc.pid,
                            process_name=pname,
                            used_vram_mb=vram_mb,
                            container_name=matched.name if matched else None,
                            owner_username=matched.owner.username if matched else None,
                        )
                    )
            except Exception:
                pass

            vram_used_mb = int(mem.used / (1024 * 1024))
            vram_total_mb = int(mem.total / (1024 * 1024))
            gpus.append(
                GpuStatus(
                    index=idx,
                    name=name,
                    utilization_percent=float(util.gpu),
                    vram_used_mb=vram_used_mb,
                    vram_total_mb=vram_total_mb,
                    vram_percent=round((vram_used_mb / max(vram_total_mb, 1)) * 100, 1),
                    temperature_c=temp,
                    power_draw_w=power_draw,
                    power_limit_w=power_limit,
                    processes=processes,
                )
            )
        return gpus

    def _match_pid_to_container(
        self, pid: int, running_containers: list[ContainerInstance]
    ) -> ContainerInstance | None:
        cgroup_path = f"/proc/{pid}/cgroup"
        try:
            with open(cgroup_path, "r", encoding="utf-8") as fh:
                content = fh.read()
            for c in running_containers:
                if c.container_id in content:
                    return c
        except Exception:
            pass
        return None

    def _simulate_gpus(self, running_containers: list[ContainerInstance]) -> list[GpuStatus]:
        gpu_containers = [c for c in running_containers if c.gpu_mode != "none"]
        total_vram = self.settings.gpu_total_vram_mb
        t = time.time()
        wave = 4.0 * math.sin(t / 2.5)

        if not gpu_containers:
            used_vram = 340
            util = round(max(0.0, 2.0 + 1.5 * math.sin(t / 3.0)), 1)
            temp = 36.0
            power = 18.5
            processes: list[GpuProcessInfo] = []
        else:
            processes = []
            used_vram = 480
            for idx, c in enumerate(gpu_containers):
                est = self._estimate_container_vram(c)
                used_vram += est
                processes.append(
                    GpuProcessInfo(
                        pid=41000 + idx * 17,
                        process_name="python3 (train.py)",
                        used_vram_mb=est,
                        container_name=c.name,
                        owner_username=c.owner.username,
                    )
                )
            used_vram = min(used_vram, total_vram - 256)
            has_exclusive = any(c.gpu_mode == "exclusive" for c in gpu_containers)
            base_util = 88.0 if has_exclusive else min(85.0, 32.0 * len(gpu_containers))
            util = round(min(99.0, max(5.0, base_util + wave)), 1)
            temp = round(48.0 + (util * 0.3), 1)
            power = round(35.0 + (util * 1.7), 1)

        return [
            GpuStatus(
                index=0,
                name=self.settings.gpu_model,
                utilization_percent=util,
                vram_used_mb=used_vram,
                vram_total_mb=total_vram,
                vram_percent=round((used_vram / total_vram) * 100, 1),
                temperature_c=temp,
                power_draw_w=power,
                power_limit_w=210.0,
                processes=processes,
            )
        ]

    def collect(self, db: Session) -> WorkstationStatus:
        mode = container_manager.get_mode()
        running_containers = db.query(ContainerInstance).filter(ContainerInstance.status == "running").all()
        total_containers = db.query(ContainerInstance).count()

        per_core = psutil.cpu_percent(interval=None, percpu=True) or [0.0]
        cpu_usage = round(sum(per_core) / max(len(per_core), 1), 1)
        mem = psutil.virtual_memory()
        disk = psutil.disk_usage("/")

        if self._ensure_nvml():
            gpus = self._read_real_gpus(running_containers)
        else:
            gpus = self._simulate_gpus(running_containers)

        primary_gpu = gpus[0] if gpus else None
        gpu_busy = (primary_gpu.utilization_percent >= 50 or primary_gpu.vram_percent >= 55) if primary_gpu else False
        gpu_light = (primary_gpu.utilization_percent >= 15 or primary_gpu.vram_percent >= 15) if primary_gpu else False
        exclusive_containers = [c for c in running_containers if c.gpu_mode == "exclusive"]

        if gpu_busy or cpu_usage >= 75 or mem.percent >= 85:
            overall_state = "busy"
            state_label = "高負載訓練中 — 建議先協調或避開大型訓練"
        elif exclusive_containers:
            owners = ", ".join(f"@{c.owner.username}" for c in exclusive_containers)
            overall_state = "light"
            state_label = f"已鎖定 GPU 獨佔（{owners} 待機中 — 目前無高負載運算）"
        elif running_containers or cpu_usage >= 25 or gpu_light:
            overall_state = "light"
            state_label = "使用中（輕量負載）— 仍有資源餘裕"
        else:
            overall_state = "idle"
            state_label = "閒置中 — 可隨時啟動訓練或開發"

        active_briefs = [
            ActiveContainerBrief(
                id=c.id,
                name=c.name,
                owner_username=c.owner.username,
                owner_display_name=c.owner.display_name,
                image_name=c.image.name,
                gpu_mode=c.gpu_mode,
                cpu_limit=c.cpu_limit,
                ram_limit_gb=c.ram_limit_gb,
                estimated_vram_mb=self._estimate_container_vram(c),
                last_started_at=c.last_started_at,
            )
            for c in running_containers
        ]

        return WorkstationStatus(
            workstation_name=self.settings.workstation_name,
            mode="real" if mode == "real" else "simulation",
            overall_state=overall_state,
            state_label=state_label,
            uptime_seconds=int(time.time() - _START_TIME),
            cpu=CpuStatus(
                model=self.settings.cpu_model,
                physical_cores=psutil.cpu_count(logical=False) or 20,
                logical_cores=psutil.cpu_count(logical=True) or 28,
                usage_percent=cpu_usage,
                per_core_percent=[round(x, 1) for x in per_core],
                temperature_c=self._read_cpu_temp(),
            ),
            memory=MemoryStatus(
                total_gb=round(mem.total / (1024**3), 1),
                used_gb=round(mem.used / (1024**3), 1),
                available_gb=round(mem.available / (1024**3), 1),
                usage_percent=round(mem.percent, 1),
            ),
            disk=DiskStatus(
                mount_point="/",
                total_gb=round(disk.total / (1024**3), 1),
                used_gb=round(disk.used / (1024**3), 1),
                free_gb=round(disk.free / (1024**3), 1),
                usage_percent=round(disk.percent, 1),
            ),
            workspace_disk=storage_service.get_workspace_disk_status(),
            gpus=gpus,
            running_containers_count=len(running_containers),
            total_containers_count=total_containers,
            active_containers=active_briefs,
            timestamp=datetime.now(timezone.utc),
        )

    def record_sample(self, db: Session) -> MetricSample:
        snap = self.collect(db)
        gpu = snap.gpus[0] if snap.gpus else None
        vram_used = gpu.vram_used_mb if gpu else 0
        vram_total = gpu.vram_total_mb if gpu else 0
        vram_free = max(0, vram_total - vram_used)

        sample = MetricSample(
            timestamp=snap.timestamp,
            cpu_percent=snap.cpu.usage_percent,
            ram_used_gb=snap.memory.used_gb,
            ram_total_gb=snap.memory.total_gb,
            ram_percent=snap.memory.usage_percent,
            gpu_util_percent=gpu.utilization_percent if gpu else 0.0,
            gpu_vram_used_mb=vram_used,
            gpu_vram_free_mb=vram_free,
            gpu_vram_total_mb=vram_total,
            gpu_temp_c=gpu.temperature_c if gpu else None,
        )
        db.add(sample)
        cutoff = datetime.now(timezone.utc) - timedelta(days=7)
        db.query(MetricSample).filter(MetricSample.timestamp < cutoff).delete(
            synchronize_session=False
        )
        db.commit()
        db.refresh(sample)
        return sample

    def get_history(self, db: Session, range_key: str = "24h") -> MetricHistoryOut:
        deltas = {
            "1h": timedelta(hours=1),
            "6h": timedelta(hours=6),
            "24h": timedelta(hours=24),
            "7d": timedelta(days=7),
        }
        valid_key = range_key if range_key in deltas else "24h"
        since = datetime.now(timezone.utc) - deltas[valid_key]

        rows = (
            db.query(MetricSample)
            .filter(MetricSample.timestamp >= since)
            .order_by(MetricSample.timestamp.asc())
            .all()
        )

        # Downsample uniformly if over 180 points to keep charts crisp and fast
        max_points = 180
        if len(rows) > max_points:
            step = len(rows) / max_points
            sampled = [rows[int(i * step)] for i in range(max_points - 1)]
            sampled.append(rows[-1])
            rows = sampled

        points: list[MetricPointOut] = []
        for r in rows:
            pt = MetricPointOut.model_validate(r)
            if pt.timestamp.tzinfo is None:
                pt.timestamp = pt.timestamp.replace(tzinfo=timezone.utc)
            points.append(pt)

        return MetricHistoryOut(
            range=valid_key,  # type: ignore[arg-type]
            points=points,
        )


resource_monitor = ResourceMonitor()
