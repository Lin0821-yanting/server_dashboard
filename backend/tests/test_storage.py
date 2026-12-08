from conftest import auth_headers, login_token


def test_storage_summary_for_admin_and_user(client, tmp_path, monkeypatch):
    from app.config import get_settings
    from app.services.storage import storage_service

    settings = get_settings()
    monkeypatch.setattr(settings, "host_workspace_root", str(tmp_path))
    storage_service.clear_cache()

    admin_token = login_token(client, "admin", "admin123")

    # Create two users with different storage quotas
    r_u1 = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": "eva",
            "display_name": "Eva",
            "password": "password123",
            "max_storage_gb": 50,
        },
    )
    assert r_u1.status_code == 201
    eva_id = r_u1.json()["id"]

    r_u2 = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": "frank",
            "display_name": "Frank",
            "password": "password123",
            "max_storage_gb": 100,
        },
    )
    assert r_u2.status_code == 201

    # Create a container for Eva and write a ~10.7 MB file inside her container workspace
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]
    c_resp = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "eva-dev",
            "user_id": eva_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 8,
            "storage_quota_gb": 50,
            "gpu_mode": "shared",
        },
    )
    assert c_resp.status_code == 201

    eva_dir = tmp_path / "eva" / "eva-dev"
    eva_dir.mkdir(parents=True, exist_ok=True)
    # Write ~10.7 MiB -> 0.01 GB when rounded to 2 decimal places
    (eva_dir / "weights.bin").write_bytes(b"0" * (11 * 1024 * 1024))
    storage_service.clear_cache()

    # Admin sees workspace_disk and all users' usage
    admin_storage = client.get("/api/monitor/storage?refresh=true", headers=auth_headers(admin_token))
    assert admin_storage.status_code == 200
    data = admin_storage.json()
    assert data["workspace_disk"]["total_gb"] > 0
    assert data["workspace_disk"]["free_gb"] >= 0
    usernames = {u["username"]: u for u in data["users"]}
    assert "eva" in usernames and "frank" in usernames
    assert usernames["eva"]["used_gb"] == 0.01
    assert usernames["eva"]["containers_count"] == 1
    assert usernames["frank"]["used_gb"] == 0.0

    # Regular user sees workspace_disk and only their own usage
    eva_token = login_token(client, "eva", "password123")
    eva_storage = client.get("/api/monitor/storage", headers=auth_headers(eva_token))
    assert eva_storage.status_code == 200
    eva_data = eva_storage.json()
    assert eva_data["me"]["username"] == "eva"
    assert eva_data["me"]["used_gb"] == 0.01
    assert len(eva_data["users"]) == 1
    assert eva_data["users"][0]["username"] == "eva"

    # Container list also includes container storage_used_gb
    eva_containers = client.get("/api/containers", headers=auth_headers(eva_token)).json()
    assert eva_containers[0]["storage_used_gb"] == 0.01

    # Workstation monitor status includes workspace_disk
    status_resp = client.get("/api/monitor/status", headers=auth_headers(eva_token))
    assert status_resp.status_code == 200
    assert "workspace_disk" in status_resp.json()
