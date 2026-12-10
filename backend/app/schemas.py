from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


# --- Auth ---
class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=6, max_length=128)


class UserSummary(BaseModel):
    id: int
    username: str
    display_name: str
    email: str
    role: Literal["admin", "user"]
    is_active: bool
    max_cpu_cores: float
    max_ram_gb: int
    max_storage_gb: int
    allocated_cpu_cores: float = 0.0
    allocated_ram_gb: int = 0
    allocated_storage_gb: int = 0
    storage_used_gb: float = 0.0
    allow_gpu: bool
    must_change_password: bool = False
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserSummary


# --- Users (Admin) ---
class UserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    display_name: str = Field(min_length=1, max_length=128)
    email: str = ""
    password: str = Field(min_length=6, max_length=128)
    role: Literal["admin", "user"] = "user"
    max_cpu_cores: float = Field(default=8.0, ge=1.0, le=64.0)
    max_ram_gb: int = Field(default=32, ge=1, le=512)
    max_storage_gb: int = Field(default=100, ge=10, le=10000)
    allow_gpu: bool = True
    must_change_password: bool = True


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=128)
    email: str | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)
    role: Literal["admin", "user"] | None = None
    is_active: bool | None = None
    max_cpu_cores: float | None = Field(default=None, ge=1.0, le=64.0)
    max_ram_gb: int | None = Field(default=None, ge=1, le=512)
    max_storage_gb: int | None = Field(default=None, ge=10, le=10000)
    allow_gpu: bool | None = None
    must_change_password: bool | None = None


# --- Images ---
class ImageTemplateCreate(BaseModel):
    name: str = Field(min_length=2, max_length=128)
    docker_image: str = Field(min_length=2, max_length=256)
    description: str = ""
    has_ssh: bool = True
    has_jupyter: bool = True
    has_codeserver: bool = True


class ImageTemplateOut(BaseModel):
    id: int
    name: str
    docker_image: str
    description: str
    has_ssh: bool
    has_jupyter: bool
    has_codeserver: bool
    is_pulled: bool
    size_gb: float | None = None
    is_infra: bool = False
    used_by_containers: list[str] = []
    pull_status: Literal["ready", "idle", "pulling", "error"] = "idle"
    pull_progress: str = ""
    pull_percent: float | None = None
    pull_error: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ImageHostSummaryOut(BaseModel):
    mode: Literal["real", "simulation"]
    host_image_count: int
    host_total_size_gb: float
    managed_count: int
    ready_count: int
    in_use_count: int = 0


class ImageSyncOut(BaseModel):
    added: int
    updated: int
    skipped_infra: int
    host_image_count: int
    images: list[ImageTemplateOut]


# --- Containers ---
class ContainerCreate(BaseModel):
    name: str = Field(min_length=2, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    user_id: int
    image_id: int
    cpu_limit: float = Field(default=4.0, ge=0.5, le=64.0)
    ram_limit_gb: int = Field(default=16, ge=1, le=512)
    shm_size_gb: int = Field(default=8, ge=1, le=256)
    storage_quota_gb: int = Field(default=50, ge=5, le=10000)
    gpu_mode: Literal["none", "shared", "exclusive"] = "shared"
    mount_datasets: bool = True
    notes: str = ""


class ContainerUpdate(BaseModel):
    cpu_limit: float | None = Field(default=None, ge=0.5, le=64.0)
    ram_limit_gb: int | None = Field(default=None, ge=1, le=512)
    storage_quota_gb: int | None = Field(default=None, ge=5, le=10000)
    gpu_mode: Literal["none", "shared", "exclusive"] | None = None
    notes: str | None = None


class ContainerConnectionInfo(BaseModel):
    ssh_command: str | None = None
    ssh_password: str = ""
    jupyter_url: str | None = None
    codeserver_url: str | None = None
    tensorboard_url: str | None = None
    jupyter_token: str = ""
    workspace_path: str
    datasets_path: str | None = None
    ssh_ready: bool = False
    jupyter_ready: bool = False
    codeserver_ready: bool = False
    services_ready: bool = False


class ContainerOut(BaseModel):
    id: int
    container_id: str
    name: str
    user_id: int
    owner_username: str
    owner_display_name: str
    image_id: int
    image_name: str
    docker_image: str
    mode: Literal["real", "simulation"] = "simulation"
    cpu_limit: float
    ram_limit_gb: int
    shm_size_gb: int
    storage_quota_gb: int
    storage_used_gb: float = 0.0
    gpu_mode: Literal["none", "shared", "exclusive"]
    mount_datasets: bool
    ssh_port: int | None
    jupyter_port: int | None
    codeserver_port: int | None
    extra_port: int | None
    status: str
    notes: str
    gpu_idle_minutes: int = 0
    gpu_idle_warning: bool = False
    gpu_auto_stop_minutes: int = 60
    last_started_at: datetime | None
    created_at: datetime
    connections: ContainerConnectionInfo


# --- Monitoring ---
class CpuStatus(BaseModel):
    model: str
    physical_cores: int
    logical_cores: int
    usage_percent: float
    per_core_percent: list[float]
    temperature_c: float | None = None


class MemoryStatus(BaseModel):
    total_gb: float
    used_gb: float
    available_gb: float
    usage_percent: float


class DiskStatus(BaseModel):
    mount_point: str
    total_gb: float
    used_gb: float
    free_gb: float
    usage_percent: float


class GpuProcessInfo(BaseModel):
    pid: int
    process_name: str
    used_vram_mb: int
    container_name: str | None = None
    owner_username: str | None = None


class GpuStatus(BaseModel):
    index: int
    name: str
    utilization_percent: float
    vram_used_mb: int
    vram_total_mb: int
    vram_percent: float
    temperature_c: float | None = None
    power_draw_w: float | None = None
    power_limit_w: float | None = None
    processes: list[GpuProcessInfo] = []


class ActiveContainerBrief(BaseModel):
    id: int
    name: str
    owner_username: str
    owner_display_name: str
    image_name: str
    gpu_mode: str
    cpu_limit: float
    ram_limit_gb: int
    estimated_vram_mb: int
    last_started_at: datetime | None


class WorkstationStatus(BaseModel):
    workstation_name: str
    mode: Literal["real", "simulation"]
    overall_state: Literal["idle", "light", "busy"]
    state_label: str
    uptime_seconds: int
    cpu: CpuStatus
    memory: MemoryStatus
    disk: DiskStatus
    workspace_disk: DiskStatus
    gpus: list[GpuStatus]
    running_containers_count: int
    total_containers_count: int
    active_containers: list[ActiveContainerBrief]
    gpu_idle_alerts: list[str] = []
    storage_over_quota_users: list[str] = []
    timestamp: datetime


class MetricPointOut(BaseModel):
    timestamp: datetime
    cpu_percent: float
    ram_used_gb: float
    ram_total_gb: float
    ram_percent: float
    gpu_util_percent: float
    gpu_vram_used_mb: int
    gpu_vram_free_mb: int
    gpu_vram_total_mb: int
    gpu_temp_c: float | None = None

    model_config = {"from_attributes": True}


class MetricHistoryOut(BaseModel):
    range: Literal["1h", "6h", "24h", "7d"]
    points: list[MetricPointOut]


# --- Storage ---
class UserStorageItem(BaseModel):
    user_id: int
    username: str
    display_name: str
    used_gb: float
    quota_gb: int
    usage_percent: float
    is_over_quota: bool
    containers_count: int
    workspace_path: str


class StorageSummaryOut(BaseModel):
    workspace_disk: DiskStatus
    me: UserStorageItem
    users: list[UserStorageItem]


# --- Audit ---
class AuditLogOut(BaseModel):
    id: int
    actor_id: int | None
    actor_username: str
    action: str
    target: str
    detail: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AuditLogPageOut(BaseModel):
    items: list[AuditLogOut]
    total: int
    page: int
    page_size: int
    total_pages: int
    users: list[str]
    actions: list[str]


class ContainerStatsOut(BaseModel):
    container_id: int
    container_name: str
    mode: Literal["real", "simulation"]
    status: str
    cpu_percent: float
    cpu_limit: float
    ram_used_gb: float
    ram_limit_gb: int
    ram_percent: float
    gpu_vram_used_mb: int
    net_rx_mb: float
    net_tx_mb: float
    pids: int
    timestamp: datetime


class NotificationConfigOut(BaseModel):
    webhook_url: str = ""
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password_set: bool = False
    smtp_use_tls: bool = True
    email_from: str = ""
    email_to: str = ""
    notify_gpu_idle: bool = True
    notify_storage_over: bool = True


class NotificationConfigUpdate(BaseModel):
    webhook_url: str | None = None
    smtp_host: str | None = None
    smtp_port: int | None = Field(default=None, ge=1, le=65535)
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_use_tls: bool | None = None
    email_from: str | None = None
    email_to: str | None = None
    notify_gpu_idle: bool | None = None
    notify_storage_over: bool | None = None


class NotificationChannelResult(BaseModel):
    enabled: bool
    ok: bool
    detail: str


class NotificationTestOut(BaseModel):
    webhook: NotificationChannelResult
    email: NotificationChannelResult
