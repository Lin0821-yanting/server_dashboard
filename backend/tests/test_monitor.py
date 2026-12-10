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


def test_exclusive_idle_gpu_reports_reserved_light_state(client, monkeypatch):
    from app.schemas import GpuStatus
    from app.services.monitor import resource_monitor

    admin_token = login_token(client, "admin", "admin123")
    u_resp = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": "david",
            "display_name": "戴同學",
            "password": "password123",
            "allow_gpu": True,
        },
    )
    david_id = u_resp.json()["id"]
    image_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    c_resp = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "david-idle-exclusive",
            "user_id": david_id,
            "image_id": image_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 8,
            "storage_quota_gb": 50,
            "gpu_mode": "exclusive",
        },
    )
    assert c_resp.status_code == 201
    assert c_resp.json()["connections"]["ssh_password"]

    # Simulate an exclusive container that is open but currently running 0% GPU/CPU/RAM load
    from types import SimpleNamespace
    import psutil

    monkeypatch.setattr(psutil, "cpu_percent", lambda **_kw: [5.0, 5.0])
    monkeypatch.setattr(
        psutil,
        "virtual_memory",
        lambda: SimpleNamespace(total=64 * 1024**3, used=16 * 1024**3, available=48 * 1024**3, percent=25.0),
    )
    monkeypatch.setattr(
        resource_monitor,
        "_simulate_gpus",
        lambda _running: [
            GpuStatus(
                index=0,
                name="NVIDIA RTX 4500",
                utilization_percent=0.0,
                vram_used_mb=800,
                vram_total_mb=32768,
                vram_percent=2.4,
                processes=[],
            )
        ],
    )
    status_resp = client.get("/api/monitor/status", headers=auth_headers(admin_token))
    assert status_resp.status_code == 200
    body = status_resp.json()
    assert body["overall_state"] == "light"
    assert "@david" in body["state_label"]
    assert "待機中" in body["state_label"]


def test_audit_logs_paged_and_user_filter(client):
    admin_token = login_token(client, "admin", "admin123")
    # Create two users and a container for user_a to generate audit events
    u1 = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={"username": "user_a", "display_name": "A", "password": "password123"},
    )
    assert u1.status_code == 201
    u1_id = u1.json()["id"]

    u2 = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={"username": "user_b", "display_name": "B", "password": "password123"},
    )
    assert u2.status_code == 201

    img_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]
    c1 = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "user_a-box",
            "user_id": u1_id,
            "image_id": img_id,
            "cpu_limit": 2.0,
            "ram_limit_gb": 8,
            "shm_size_gb": 4,
            "storage_quota_gb": 20,
            "gpu_mode": "none",
        },
    )
    assert c1.status_code == 201

    user_a_token = login_token(client, "user_a", "password123")
    assert user_a_token

    # Test pagination
    page1 = client.get(
        "/api/audit/paged?page=1&page_size=2",
        headers=auth_headers(admin_token),
    )
    assert page1.status_code == 200
    p1_data = page1.json()
    assert len(p1_data["items"]) == 2
    assert p1_data["total"] >= 5
    assert p1_data["total_pages"] >= 3
    assert "user_a" in p1_data["users"]

    # Test user filter: matches user_a's own login AND admin actions targeting/owning user_a
    filtered = client.get(
        "/api/audit/paged?user=user_a",
        headers=auth_headers(admin_token),
    )
    assert filtered.status_code == 200
    f_items = filtered.json()["items"]
    actions = {item["action"] for item in f_items}
    assert "LOGIN" in actions
    assert "CREATE_USER" in actions
    assert "CREATE_CONTAINER" in actions
    assert all(
        item["actor_username"] == "user_a"
        or item["target"] == "user_a"
        or "owner=user_a" in item["detail"]
        for item in f_items
    )

    # Test action filter + search query
    by_action = client.get(
        "/api/audit/paged?action=CREATE_CONTAINER&q=user_a-box",
        headers=auth_headers(admin_token),
    )
    assert by_action.status_code == 200
    assert by_action.json()["total"] == 1


def test_monitor_record_sample_and_history(client):
    from app.database import SessionLocal
    from app.services.monitor import resource_monitor

    admin_token = login_token(client, "admin", "admin123")

    db = SessionLocal()
    try:
        s1 = resource_monitor.record_sample(db)
        s2 = resource_monitor.record_sample(db)
        assert s1.id != s2.id
    finally:
        db.close()

    hist_resp = client.get(
        "/api/monitor/history?range=1h",
        headers=auth_headers(admin_token),
    )
    assert hist_resp.status_code == 200
    data = hist_resp.json()
    assert data["range"] == "1h"
    assert len(data["points"]) >= 2
    pt = data["points"][-1]
    assert "gpu_vram_used_mb" in pt
    assert "gpu_vram_free_mb" in pt
    assert "gpu_util_percent" in pt
    assert "cpu_percent" in pt


def test_gpu_idle_warning_and_auto_stop_policy(client):
    from datetime import datetime, timedelta, timezone
    from app.database import SessionLocal
    from app.services.monitor import resource_monitor

    admin_token = login_token(client, "admin", "admin123")
    stu = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={"username": "idle_user", "display_name": "Idle", "password": "password123", "allow_gpu": True},
    )
    assert stu.status_code == 201
    uid = stu.json()["id"]
    img_id = client.get("/api/images", headers=auth_headers(admin_token)).json()[0]["id"]

    c_resp = client.post(
        "/api/containers",
        headers=auth_headers(admin_token),
        json={
            "name": "idle-exclusive-box",
            "user_id": uid,
            "image_id": img_id,
            "cpu_limit": 4.0,
            "ram_limit_gb": 16,
            "shm_size_gb": 8,
            "storage_quota_gb": 40,
            "gpu_mode": "exclusive",
        },
    )
    assert c_resp.status_code == 201
    cid = c_resp.json()["id"]

    from app.models import ContainerInstance

    now_real = datetime.now(timezone.utc)
    t0 = now_real - timedelta(minutes=40)
    with SessionLocal() as db:
        inst = db.get(ContainerInstance, cid)
        assert inst is not None
        inst.last_started_at = now_real - timedelta(minutes=45)
        db.commit()

        # First idle sample at t0 starts the idle timer
        r1 = resource_monitor.evaluate_gpu_idle_policy(
            db, gpu_util=0.0, active_container_ids=set(), now=t0
        )
        assert r1 == {"warned": 0, "stopped": 0}

        # At real wall-clock now (40m later) -> warning triggered (>= 30m default), still running
        r2 = resource_monitor.evaluate_gpu_idle_policy(
            db, gpu_util=0.0, active_container_ids=set(), now=now_real
        )
        assert r2 == {"warned": 1, "stopped": 0}

    # Verify warning surfaced in monitor/status and containers API
    status_body = client.get("/api/monitor/status", headers=auth_headers(admin_token)).json()
    assert any("idle-exclusive-box" in alert for alert in status_body["gpu_idle_alerts"])

    # Verify auto-stop at t0 + 65 min (>= 60m default)
    with SessionLocal() as db:
        r3 = resource_monitor.evaluate_gpu_idle_policy(
            db, gpu_util=0.0, active_container_ids=set(), now=t0 + timedelta(minutes=65)
        )
        assert r3["stopped"] == 1

    c_after = client.get(f"/api/containers/{cid}", headers=auth_headers(admin_token)).json()
    assert c_after["status"] == "stopped"
    audit_actions = [a["action"] for a in client.get("/api/audit?limit=10", headers=auth_headers(admin_token)).json()]
    assert "AUTO_STOP_IDLE_GPU" in audit_actions


def test_notification_settings_crud_and_test_dispatch(client, monkeypatch):
    from app.services.notifier import alert_notifier

    admin_token = login_token(client, "admin", "admin123")
    stu_resp = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={"username": "notify_stu", "display_name": "Stu", "password": "password123"},
    )
    assert stu_resp.status_code == 201
    stu_token = login_token(client, "notify_stu", "password123")

    # Non-admin cannot access notifications config
    assert client.get("/api/monitor/notifications", headers=auth_headers(stu_token)).status_code == 403

    # Admin updates webhook + SMTP settings
    upd = client.put(
        "/api/monitor/notifications",
        headers=auth_headers(admin_token),
        json={
            "webhook_url": "https://discord.com/api/webhooks/test/token",
            "smtp_host": "smtp.example.com",
            "smtp_port": 587,
            "smtp_username": "bot@example.com",
            "smtp_password": "secret-app-password",
            "smtp_use_tls": True,
            "email_from": "bot@example.com",
            "email_to": "admin@example.com",
            "notify_gpu_idle": True,
            "notify_storage_over": True,
        },
    )
    assert upd.status_code == 200
    body = upd.json()
    assert body["webhook_url"] == "https://discord.com/api/webhooks/test/token"
    assert body["smtp_password_set"] is True
    assert "smtp_password" not in body

    monkeypatch.setattr(alert_notifier, "_deliver_webhook", lambda *args, **kwargs: (True, "HTTP 204"))
    monkeypatch.setattr(alert_notifier, "_deliver_email", lambda *args, **kwargs: (True, "已寄送至 1 位收件人"))

    test_resp = client.post("/api/monitor/notifications/test", headers=auth_headers(admin_token))
    assert test_resp.status_code == 200
    res = test_resp.json()
    assert res["webhook"]["enabled"] is True and res["webhook"]["ok"] is True
    assert res["email"]["enabled"] is True and res["email"]["ok"] is True

