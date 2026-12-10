import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

from .auth import hash_password
from .config import get_settings
from .database import Base, SessionLocal, engine
from .models import ImageTemplate, NotificationSetting, User
from .routers import audit, auth, containers, images, monitor, users
from .services.container_mgr import container_manager
from .services.monitor import resource_monitor

PRESET_IMAGES = [
    {
        "name": "PyTorch 2.7 + CUDA 12.8 (Blackwell / RTX PRO 4500 適用)",
        "docker_image": "pytorch/pytorch:2.7.1-cuda12.8-cudnn9-devel",
        "description": "支援 Blackwell (RTX PRO 4500) 的 CUDA 12.8 PyTorch 映像檔，啟動時自動配置 Jupyter / SSH / Web VS Code",
        "has_ssh": True,
        "has_jupyter": True,
        "has_codeserver": True,
        "is_pulled": False,
    },
    {
        "name": "TensorFlow 2.16 + CUDA 12.3",
        "docker_image": "nvcr.io/nvidia/tensorflow:24.06-tf2-py3",
        "description": "NVIDIA 官方 TensorFlow 2 GPU 開發映像檔",
        "has_ssh": True,
        "has_jupyter": True,
        "has_codeserver": False,
        "is_pulled": True,
    },
    {
        "name": "Ubuntu 22.04 + Conda (CPU/前處理)",
        "docker_image": "continuumio/miniconda3:latest",
        "description": "輕量級 Python/Conda 環境，適合資料前處理與一般開發測試",
        "has_ssh": True,
        "has_jupyter": True,
        "has_codeserver": True,
        "is_pulled": True,
    },
]


def seed_initial_data(db: Session) -> None:
    settings = get_settings()
    admin = db.query(User).filter(User.username == settings.default_admin_username).first()
    if not admin:
        admin = User(
            username=settings.default_admin_username,
            display_name="實驗室管理員",
            email="admin@lab.local",
            password_hash=hash_password(settings.default_admin_password),
            role="admin",
            max_cpu_cores=20.0,
            max_ram_gb=64,
            max_storage_gb=1000,
            allow_gpu=True,
            must_change_password=True,
        )
        db.add(admin)

    if db.query(ImageTemplate).count() == 0:
        for tpl in PRESET_IMAGES:
            db.add(ImageTemplate(**tpl))

    if db.get(NotificationSetting, 1) is None:
        db.add(
            NotificationSetting(
                id=1,
                webhook_url=settings.alert_webhook_url,
                smtp_host=settings.smtp_host,
                smtp_port=settings.smtp_port,
                smtp_username=settings.smtp_username,
                smtp_password=settings.smtp_password,
                smtp_use_tls=settings.smtp_use_tls,
                email_from=settings.alert_email_from,
                email_to=settings.alert_email_to,
            )
        )

    db.commit()


def ensure_schema_migrations() -> None:
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    if "users" in tables:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        if "must_change_password" not in user_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT 0"))
    if "containers" in tables:
        cols = {c["name"] for c in inspector.get_columns("containers")}
        if "ssh_password" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE containers ADD COLUMN ssh_password VARCHAR(64) NOT NULL DEFAULT ''"))
        if "gpu_idle_since" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE containers ADD COLUMN gpu_idle_since DATETIME"))
    if "image_templates" in tables:
        img_cols = {c["name"] for c in inspector.get_columns("image_templates")}
        if "size_gb" not in img_cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE image_templates ADD COLUMN size_gb FLOAT"))


async def _telemetry_sampler_loop() -> None:
    while True:
        try:
            db = SessionLocal()
            try:
                resource_monitor.record_sample(db)
                resource_monitor.evaluate_gpu_idle_policy(db)
            finally:
                db.close()
        except Exception:
            pass
        await asyncio.sleep(30.0)


async def _docker_reconcile_loop() -> None:
    while True:
        try:
            db = SessionLocal()
            try:
                container_manager.reconcile_containers(db)
            finally:
                db.close()
        except Exception:
            pass
        await asyncio.sleep(15.0)


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_schema_migrations()
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    sampler_task = asyncio.create_task(_telemetry_sampler_loop())
    reconcile_task = asyncio.create_task(_docker_reconcile_loop())
    try:
        yield
    finally:
        for task in (sampler_task, reconcile_task):
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.8.0",
        description="實驗室工作站資源監控與 Docker/GPU 容器管理平台",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.get_cors_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth.router)
    app.include_router(monitor.router)
    app.include_router(users.router)
    app.include_router(images.router)
    app.include_router(containers.router)
    app.include_router(audit.router)

    @app.get("/api/health")
    def health():
        return {"status": "ok", "mode": container_manager.get_mode()}

    return app


app = create_app()
