import os
import sys
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure backend/ is importable and configure isolated simulation test DB before importing app
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

_TEST_DB_FILE = Path(tempfile.gettempdir()) / "lab_workstation_test.db"
if _TEST_DB_FILE.exists():
    _TEST_DB_FILE.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_FILE.as_posix()}"
os.environ["DOCKER_MODE"] = "simulation"

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app, seed_initial_data  # noqa: E402
from app.services.notifier import alert_notifier  # noqa: E402
from app.services.rate_limit import login_rate_limiter  # noqa: E402
from app.services.storage import storage_service  # noqa: E402


@pytest.fixture(autouse=True)
def reset_database():
    login_rate_limiter.clear()
    alert_notifier.clear_cache()
    storage_service.clear_cache()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    yield


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


def login_token(client: TestClient, username: str, password: str) -> str:
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
