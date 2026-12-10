from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "LabWorkstation Manager"
    jwt_secret: str = "dev-lab-workstation-secret-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 24

    database_url: str = "sqlite:///./lab_server.db"

    # Host storage & network settings (configured for the Ubuntu i7-14700 + RTX 4500 workstation)
    host_workspace_root: str = "/lab_data/users"
    host_datasets_root: str = "/lab_data/datasets"
    host_public_address: str = "localhost"

    # Dynamic port allocation pool for SSH / JupyterLab / code-server / custom ports
    port_range_start: int = 10000
    port_range_end: int = 19999

    # Docker orchestration mode: "auto" | "real" | "simulation"
    docker_mode: str = "auto"

    # Initial bootstrap admin credentials
    default_admin_username: str = "admin"
    default_admin_password: str = "admin123"

    # Workstation baseline metadata (used when running in simulation mode)
    workstation_name: str = "AI Lab Workstation-01"
    cpu_model: str = "Intel Core i7-14700"
    gpu_model: str = "NVIDIA RTX 4500 Ada Generation"
    gpu_total_vram_mb: int = 24576

    # Security: CORS & Login rate limiting
    cors_allowed_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8080,http://127.0.0.1:8080,"
        "https://localhost:8444,https://127.0.0.1:8444"
    )
    login_rate_limit_max_attempts: int = 8
    login_rate_limit_window_seconds: int = 300

    # Fairness & Quota enforcement (0 disables idle warn/stop)
    gpu_idle_warn_minutes: int = 30
    gpu_idle_auto_stop_minutes: int = 60
    enforce_storage_quota_on_start: bool = True
    alert_webhook_url: str = ""

    # Optional SMTP email alerts
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_use_tls: bool = True
    alert_email_from: str = ""
    alert_email_to: str = ""

    def get_cors_origins(self) -> list[str]:
        origins = [o.strip() for o in self.cors_allowed_origins.split(",") if o.strip()]
        host = self.host_public_address.strip()
        if host and host not in ("localhost", "127.0.0.1"):
            for scheme, port in (("http", 8080), ("https", 8444)):
                candidate = f"{scheme}://{host}:{port}"
                if candidate not in origins:
                    origins.append(candidate)
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
