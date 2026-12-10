from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(128), nullable=False)
    email: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    role: Mapped[str] = mapped_column(String(16), default="user", nullable=False)  # "admin" | "user"
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Resource quota ceiling for this user
    max_cpu_cores: Mapped[float] = mapped_column(Float, default=8.0, nullable=False)
    max_ram_gb: Mapped[int] = mapped_column(Integer, default=32, nullable=False)
    max_storage_gb: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    allow_gpu: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    containers: Mapped[list["ContainerInstance"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )


class ImageTemplate(Base):
    __tablename__ = "image_templates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    docker_image: Mapped[str] = mapped_column(String(256), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    has_ssh: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    has_jupyter: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    has_codeserver: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_pulled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    size_gb: Mapped[float | None] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    containers: Mapped[list["ContainerInstance"]] = relationship(back_populates="image")


class ContainerInstance(Base):
    __tablename__ = "containers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    container_id: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    image_id: Mapped[int] = mapped_column(ForeignKey("image_templates.id", ondelete="RESTRICT"), nullable=False)

    # Allocated resources
    cpu_limit: Mapped[float] = mapped_column(Float, default=4.0, nullable=False)
    ram_limit_gb: Mapped[int] = mapped_column(Integer, default=16, nullable=False)
    shm_size_gb: Mapped[int] = mapped_column(Integer, default=8, nullable=False)
    storage_quota_gb: Mapped[int] = mapped_column(Integer, default=50, nullable=False)
    gpu_mode: Mapped[str] = mapped_column(String(16), default="shared", nullable=False)  # "none" | "shared" | "exclusive"
    mount_datasets: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Mapped host ports
    ssh_port: Mapped[int | None] = mapped_column(Integer, nullable=True)
    jupyter_port: Mapped[int | None] = mapped_column(Integer, nullable=True)
    codeserver_port: Mapped[int | None] = mapped_column(Integer, nullable=True)
    extra_port: Mapped[int | None] = mapped_column(Integer, nullable=True)
    jupyter_token: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    ssh_password: Mapped[str] = mapped_column(String(64), default="", nullable=False)

    status: Mapped[str] = mapped_column(String(32), default="running", nullable=False)  # "running" | "stopped" | "error"
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)

    last_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    gpu_idle_since: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    owner: Mapped["User"] = relationship(back_populates="containers")
    image: Mapped["ImageTemplate"] = relationship(back_populates="containers")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    actor_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actor_username: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    target: Mapped[str] = mapped_column(String(128), nullable=False)
    detail: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class MetricSample(Base):
    __tablename__ = "metric_samples"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, index=True, nullable=False)
    cpu_percent: Mapped[float] = mapped_column(Float, nullable=False)
    ram_used_gb: Mapped[float] = mapped_column(Float, nullable=False)
    ram_total_gb: Mapped[float] = mapped_column(Float, nullable=False)
    ram_percent: Mapped[float] = mapped_column(Float, nullable=False)
    gpu_util_percent: Mapped[float] = mapped_column(Float, nullable=False)
    gpu_vram_used_mb: Mapped[int] = mapped_column(Integer, nullable=False)
    gpu_vram_free_mb: Mapped[int] = mapped_column(Integer, nullable=False)
    gpu_vram_total_mb: Mapped[int] = mapped_column(Integer, nullable=False)
    gpu_temp_c: Mapped[float | None] = mapped_column(Float, nullable=True)


class NotificationSetting(Base):
    __tablename__ = "notification_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    webhook_url: Mapped[str] = mapped_column(Text, default="", nullable=False)
    smtp_host: Mapped[str] = mapped_column(String(256), default="", nullable=False)
    smtp_port: Mapped[int] = mapped_column(Integer, default=587, nullable=False)
    smtp_username: Mapped[str] = mapped_column(String(256), default="", nullable=False)
    smtp_password: Mapped[str] = mapped_column(String(256), default="", nullable=False)
    smtp_use_tls: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    email_from: Mapped[str] = mapped_column(String(256), default="", nullable=False)
    email_to: Mapped[str] = mapped_column(Text, default="", nullable=False)
    notify_gpu_idle: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notify_storage_over: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
