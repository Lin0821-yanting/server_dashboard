from conftest import auth_headers, login_token


def test_monitor_status_and_audit_logs(client):
    admin_token = login_token(client, "admin", "admin123")

    # Initially no containers running
    status_resp = client.get("/api/monitor/status", headers=auth_headers(admin_token))
    assert status_resp.status_code == 200
    data = status_resp.json()
    assert data["mode"] == "simulation"
    assert len(data["gpus"]) >= 1
    assert data["running_containers_count"] == 0

    # Create a student & exclusive GPU container -> workstation becomes busy
    u_resp = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": "charlie",
            "display_name": "陳同學",
            "password": "password123",
            "allow_gpu": True,
        },
    )
    charlie_id = u_resp.json()["id"]
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    c_resp = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "charlie-llm-train",
            "user_id": charlie_id,
            "image_id": image_id,
            "cpu_limit": 6.0,
            "ram_limit_gb": 24,
            "shm_size_gb": 8,
            "storage_quota_gb": 80,
            "gpu_mode": "exclusive",
        },
    )
    assert c_resp.status_code == 201

    busy_resp = client.get("/api/monitor/status", headers=auth_headers(admin_token))
    assert busy_resp.status_code == 200
    busy_data = busy_resp.json()
    assert busy_data["overall_state"] == "busy"
    assert busy_data["running_containers_count"] == 1
    assert busy_data["active_containers"][0]["owner_username"] == "charlie"
    assert len(busy_data["gpus"][0]["processes"]) == 1

    # Audit logs recorded actions
    audit_resp = client.get("/api/audit", headers=auth_headers(admin_token))
    assert audit_resp.status_code == 200
    actions = [entry["action"] for entry in audit_resp.json()]
    assert "CREATE_USER" in actions
    assert "CREATE_CONTAINER" in actions


def test_monitor_websocket_stream(client):
    admin_token = login_token(client, "admin", "admin123")
    with client.websocket_connect(f"/api/monitor/ws?token={admin_token}") as ws:
        payload = ws.receive_json()
        assert payload["mode"] == "simulation"
        assert "cpu" in payload
        assert "gpus" in payload

