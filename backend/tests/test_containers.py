from conftest import auth_headers, login_token


def _create_student(client, admin_token: str, username: str, allow_gpu: bool = True) -> int:
    resp = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": username,
            "display_name": username.capitalize(),
            "password": "password123",
            "role": "user",
            "max_cpu_cores": 8.0,
            "max_ram_gb": 32,
            "max_storage_gb": 100,
            "allow_gpu": allow_gpu,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def test_container_provisioning_quotas_and_isolation(client):
    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=True)
    bob_id = _create_student(client, admin_token, "bob", allow_gpu=False)

    images = client.get("/api/images", headers=auth_headers(admin_token)).json()
    assert len(images) >= 1
    image_id = images[0]["id"]

    # Exceeding RAM quota fails
    bad_quota = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-too-big",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 64,
            "shm_size_gb": 8,
            "storage_quota_gb": 50,
            "gpu_mode": "shared",
        },
    )
    assert bad_quota.status_code == 400

    # Bob is not allowed GPU
    bad_gpu = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "bob-gpu-denied",
            "user_id": bob_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 30,
            "gpu_mode": "shared",
        },
    )
    assert bad_gpu.status_code == 400

    # Create valid shared GPU container for Alice
    c_alice = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-pytorch",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 8,
            "storage_quota_gb": 50,
            "gpu_mode": "shared",
        },
    )
    assert c_alice.status_code == 201, c_alice.text
    alice_container = c_alice.json()
    assert alice_container["status"] == "running"
    assert alice_container["ssh_port"] is not None
    assert alice_container["jupyter_port"] is not None
    assert "ssh -p" in alice_container["connections"]["ssh_command"]

    # Create CPU-only container for Bob
    c_bob = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "bob-cpu",
            "user_id": bob_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 30,
            "gpu_mode": "none",
        },
    )
    assert c_bob.status_code == 201
    bob_container = c_bob.json()
    assert bob_container["ssh_port"] != alice_container["ssh_port"]

    # Bob only sees his own container and cannot stop Alice's
    bob_token = login_token(client, "bob", "password123")
    bob_list = client.get("/api/containers", headers=auth_headers(bob_token)).json()
    assert len(bob_list) == 1
    assert bob_list[0]["name"] == "bob-cpu"

    forbidden_stop = client.post(
        f"/api/containers/{alice_container['id']}/stop",
        headers=auth_headers(bob_token),
    )
    assert forbidden_stop.status_code == 403

    # Alice can stop, check logs, and restart her own container
    alice_token = login_token(client, "alice", "password123")
    stop_resp = client.post(
        f"/api/containers/{alice_container['id']}/stop",
        headers=auth_headers(alice_token),
    )
    assert stop_resp.status_code == 200
    assert stop_resp.json()["status"] == "stopped"

    logs_resp = client.get(
        f"/api/containers/{alice_container['id']}/logs",
        headers=auth_headers(alice_token),
    )
    assert logs_resp.status_code == 200
    assert "alice-pytorch" in logs_resp.json()["logs"]


def test_gpu_exclusive_lock_conflict(client):
    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=True)
    bob_id = _create_student(client, admin_token, "bob", allow_gpu=True)
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    # Alice starts an exclusive GPU training container
    r1 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-train-exclusive",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 8.0,
            "ram_limit_gb": 32,
            "shm_size_gb": 16,
            "storage_quota_gb": 80,
            "gpu_mode": "exclusive",
        },
    )
    assert r1.status_code == 201

    # Bob cannot launch a shared GPU container while Alice holds exclusive GPU
    r2 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "bob-shared-blocked",
            "user_id": bob_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 8,
            "storage_quota_gb": 50,
            "gpu_mode": "shared",
        },
    )
    assert r2.status_code == 409


def test_startup_command_has_valid_shell_syntax():
    from app.services.container_mgr import container_manager

    cmd = container_manager.build_startup_command(
        ssh_port=10000,
        jupyter_port=10001,
        codeserver_port=10002,
    )
    assert "& &&" not in cmd
    assert "tail -f /tmp/lab-init.log" in cmd
    assert "python3-pip" in cmd
    assert "--break-system-packages" in cmd
    assert "export PATH=\"$HOME/.local/bin:/usr/local/bin:$PATH\"" in cmd


def test_update_user_and_container_quotas(client):
    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=True)
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    created = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-scale",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 8,
            "storage_quota_gb": 50,
            "gpu_mode": "shared",
        },
    )
    assert created.status_code == 201
    cid = created.json()["id"]

    # Non-admin user cannot adjust container resources
    alice_token = login_token(client, "alice", "password123")
    forbidden = client.patch(
        f"/api/containers/{cid}",
        headers=auth_headers(alice_token),
        json={"cpu_limit": 6.0},
    )
    assert forbidden.status_code == 403

    # Scaling container beyond user's current quota (8 CPU / 100 GB) fails
    too_high = client.patch(
        f"/api/containers/{cid}",
        headers=auth_headers(admin_token),
        json={"cpu_limit": 12.0, "storage_quota_gb": 200},
    )
    assert too_high.status_code == 400

    # Admin increases Alice's account quota first, then scales the existing container
    u_patch = client.patch(
        f"/api/users/{alice_id}",
        headers=auth_headers(admin_token),
        json={"max_cpu_cores": 16.0, "max_ram_gb": 48, "max_storage_gb": 300},
    )
    assert u_patch.status_code == 200

    c_patch = client.patch(
        f"/api/containers/{cid}",
        headers=auth_headers(admin_token),
        json={
            "cpu_limit": 12.0,
            "ram_limit_gb": 32,
            "storage_quota_gb": 200,
            "gpu_mode": "exclusive",
            "notes": "Expanded for VLM training",
        },
    )
    assert c_patch.status_code == 200, c_patch.text
    updated = c_patch.json()
    assert updated["cpu_limit"] == 12.0
    assert updated["ram_limit_gb"] == 32
    assert updated["storage_quota_gb"] == 200
    assert updated["gpu_mode"] == "exclusive"
    assert updated["notes"] == "Expanded for VLM training"


def test_aggregate_user_quota_across_multiple_containers(client):
    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=True)
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    # First container uses 4 CPU, 16 GB RAM, 60 GB storage
    r1 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-c1",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 4,
            "storage_quota_gb": 60,
            "gpu_mode": "shared",
        },
    )
    assert r1.status_code == 201

    # /api/users reports aggregate allocated quotas
    users = client.get("/api/users", headers=auth_headers(admin_token)).json()
    alice = next(u for u in users if u["id"] == alice_id)
    assert alice["allocated_cpu_cores"] == 4.0
    assert alice["allocated_ram_gb"] == 16
    assert alice["allocated_storage_gb"] == 60

    # Second container requesting 5 CPU -> 4 + 5 = 9 > 8 fails
    cpu_over = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-c2-over-cpu",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 5.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 20,
            "gpu_mode": "none",
        },
    )
    assert cpu_over.status_code == 400

    # Second container requesting 50 GB storage -> 60 + 50 = 110 > 100 fails
    disk_over = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-c2-over-disk",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 4,
            "storage_quota_gb": 50,
            "gpu_mode": "none",
        },
    )
    assert disk_over.status_code == 400

    # Second container fitting remaining quota (4 CPU, 16 GB RAM, 40 GB storage) succeeds
    r2 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-c2-ok",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 4,
            "storage_quota_gb": 40,
            "gpu_mode": "none",
        },
    )
    assert r2.status_code == 201


def test_docker_reconcile_and_service_readiness_probe(client, monkeypatch):
    from types import SimpleNamespace
    from app.database import SessionLocal
    from app.services.container_mgr import container_manager

    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=True)
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    c1 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-sync-1",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 20,
            "gpu_mode": "shared",
        },
    ).json()
    c2 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-sync-2",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 20,
            "gpu_mode": "none",
        },
    ).json()

    fake_c1 = SimpleNamespace(
        id="deadbeef111122223333",
        name="alice-sync-1",
        status="running",
        attrs={"State": {"Pid": 999999}, "NetworkSettings": {"IPAddress": "172.17.0.9"}},
    )
    # alice-sync-2 intentionally omitted -> should reconcile to "missing"
    fake_client = SimpleNamespace(
        containers=SimpleNamespace(
            list=lambda all=True: [fake_c1],
            get=lambda cid: fake_c1,
        )
    )

    prev_mode = container_manager._mode
    prev_client = container_manager._docker_client
    try:
        container_manager._mode = "real"
        container_manager._docker_client = fake_client
        # Only sshd (22) and jupyter (8888) are listening; code-server (8080) still booting
        monkeypatch.setattr(container_manager, "_read_proc_listening_ports", lambda pid: {22, 8888})

        with SessionLocal() as db:
            summary = container_manager.reconcile_containers(db)
            assert summary["missing"] == 1
            assert summary["updated"] >= 2

        listed = client.get("/api/containers?all_users=true", headers=auth_headers(admin_token)).json()
        by_name = {item["name"]: item for item in listed}
        assert by_name["alice-sync-2"]["status"] == "missing"
        assert by_name["alice-sync-1"]["status"] == "running"
        assert by_name["alice-sync-1"]["connections"]["ssh_ready"] is True
        assert by_name["alice-sync-1"]["connections"]["jupyter_ready"] is True
        assert by_name["alice-sync-1"]["connections"]["codeserver_ready"] is False
        assert by_name["alice-sync-1"]["connections"]["services_ready"] is False
    finally:
        container_manager._mode = prev_mode
        container_manager._docker_client = prev_client


def test_storage_over_quota_blocks_container_start_and_create(client, monkeypatch):
    from app.services.storage import storage_service

    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=True)
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    c1 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-disk-box",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 40,
            "gpu_mode": "none",
        },
    ).json()
    assert client.post(f"/api/containers/{c1['id']}/stop", headers=auth_headers(admin_token)).status_code == 200

    # Simulate Alice exceeding her 100 GB user quota
    monkeypatch.setattr(storage_service, "get_user_storage_gb", lambda username, use_cache=True: 120.5 if username == "alice" else 0.0)

    blocked_start = client.post(f"/api/containers/{c1['id']}/start", headers=auth_headers(admin_token))
    assert blocked_start.status_code == 409

    blocked_create = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-disk-box-2",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 20,
            "gpu_mode": "none",
        },
    )
    assert blocked_create.status_code == 409

    status_body = client.get("/api/monitor/status", headers=auth_headers(admin_token)).json()
    assert any("@alice" in item for item in status_body["storage_over_quota_users"])


def test_container_stats_and_live_logs_ws(client):
    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=True)
    bob_id = _create_student(client, admin_token, "bob", allow_gpu=False)
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    c1 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-stats-ws",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 8,
            "storage_quota_gb": 40,
            "gpu_mode": "shared",
        },
    ).json()
    cid = c1["id"]

    alice_token = login_token(client, "alice", "password123")
    bob_token = login_token(client, "bob", "password123")

    # Bob cannot read Alice's stats
    assert client.get(f"/api/containers/{cid}/stats", headers=auth_headers(bob_token)).status_code == 403

    # Alice can read stats snapshot
    stats_resp = client.get(f"/api/containers/{cid}/stats", headers=auth_headers(alice_token))
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert stats["container_name"] == "alice-stats-ws"
    assert stats["ram_limit_gb"] == 16
    assert stats["gpu_vram_used_mb"] > 0

    # Alice receives initial log snapshot via WebSocket
    with client.websocket_connect(f"/api/containers/{cid}/logs/ws?token={alice_token}") as ws:
        msg = ws.receive_json()
        assert msg["type"] == "snapshot"
        assert any("alice-stats-ws" in line for line in msg["lines"])


def test_port_allocation_avoids_immediate_reuse_after_delete(client):
    from app.services.container_mgr import container_manager

    cmd = container_manager.build_startup_command(
        ssh_port=10020,
        jupyter_port=10021,
        codeserver_port=10022,
    )
    assert "/etc/ssh/lab_host_keys/ssh_host_ed25519_key" in cmd
    assert "HostKey /etc/ssh/ssh_host_ed25519_key" in cmd

    admin_token = login_token(client, "admin", "admin123")
    alice_id = _create_student(client, admin_token, "alice", allow_gpu=False)
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    first = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-port-1",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 20,
            "gpu_mode": "none",
        },
    ).json()
    first_ssh = first["ssh_port"]

    del_resp = client.delete(f"/api/containers/{first['id']}", headers=auth_headers(admin_token))
    assert del_resp.status_code == 204

    second = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "alice-port-2",
            "user_id": alice_id,
            "image_id": image_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 20,
            "gpu_mode": "none",
        },
    ).json()
    assert second["ssh_port"] > first_ssh
