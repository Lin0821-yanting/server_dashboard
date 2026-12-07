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


@lru_cache
def get_settings() -> Settings:
    return Settings()
