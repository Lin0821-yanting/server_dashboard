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
