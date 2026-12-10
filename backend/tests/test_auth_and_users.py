from conftest import auth_headers, login_token


def test_admin_login_and_me(client):
    token = login_token(client, "admin", "admin123")
    resp = client.get("/api/auth/me", headers=auth_headers(token))
    assert resp.status_code == 200
    data = resp.json()
    assert data["username"] == "admin"
    assert data["role"] == "admin"


def test_admin_user_crud_and_rbac(client):
    admin_token = login_token(client, "admin", "admin123")

    # Create student user
    create_resp = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": "alice",
            "display_name": "王小明",
            "email": "alice@lab.edu",
            "password": "password123",
            "role": "user",
            "max_cpu_cores": 8.0,
            "max_ram_gb": 32,
            "max_storage_gb": 100,
            "allow_gpu": True,
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    alice_id = create_resp.json()["id"]

    # Duplicate username rejected
    dup_resp = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": "alice",
            "display_name": "Duplicate",
            "password": "password123",
        },
    )
    assert dup_resp.status_code == 409

    # Student logs in and cannot access admin users list
    alice_token = login_token(client, "alice", "password123")
    forbidden_resp = client.get("/api/users", headers=auth_headers(alice_token))
    assert forbidden_resp.status_code == 403

    # Student changes password
    pw_resp = client.post(
        "/api/auth/password",
        headers=auth_headers(alice_token),
        json={"current_password": "password123", "new_password": "newpass456"},
    )
    assert pw_resp.status_code == 200
    assert login_token(client, "alice", "newpass456")

    # Admin cannot demote currently logged-in admin account
    me_id = client.get("/api/auth/me", headers=auth_headers(admin_token)).json()["id"]
    demote_resp = client.patch(
        f"/api/users/{me_id}",
        headers=auth_headers(admin_token),
        json={"role": "user"},
    )
    assert demote_resp.status_code == 400

    # Admin updates quota & deletes user
    patch_resp = client.patch(
        f"/api/users/{alice_id}",
        headers=auth_headers(admin_token),
        json={"max_cpu_cores": 12.0, "max_ram_gb": 48, "max_storage_gb": 250},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["max_cpu_cores"] == 12.0
    assert patch_resp.json()["max_ram_gb"] == 48
    assert patch_resp.json()["max_storage_gb"] == 250

    del_resp = client.delete(f"/api/users/{alice_id}", headers=auth_headers(admin_token))
    assert del_resp.status_code == 204


def test_default_admin_must_change_password_flag(client):
    admin_token = login_token(client, "admin", "admin123")
    me_resp = client.get("/api/auth/me", headers=auth_headers(admin_token))
    assert me_resp.status_code == 200
    assert me_resp.json()["must_change_password"] is True

    # Cannot reuse default password as new password
    reuse_resp = client.post(
        "/api/auth/password",
        headers=auth_headers(admin_token),
        json={"current_password": "admin123", "new_password": "admin123"},
    )
    assert reuse_resp.status_code == 400

    # Changing to a strong password clears must_change_password
    ok_resp = client.post(
        "/api/auth/password",
        headers=auth_headers(admin_token),
        json={"current_password": "admin123", "new_password": "LabAdmin#2026"},
    )
    assert ok_resp.status_code == 200
    me_after = client.get("/api/auth/me", headers=auth_headers(admin_token))
    assert me_after.json()["must_change_password"] is False


def test_student_first_login_password_alert_and_admin_reset(client):
    admin_token = login_token(client, "admin", "admin123")
    create_resp = client.post(
        "/api/users",
        headers=auth_headers(admin_token),
        json={
            "username": "newstudent",
            "display_name": "新生測試",
            "password": "InitPassword1",
            "role": "user",
        },
    )
    assert create_resp.status_code == 201
    uid = create_resp.json()["id"]
    assert create_resp.json()["must_change_password"] is True

    # Newly created user sees must_change_password=True on login and /me
    stu_token = login_token(client, "newstudent", "InitPassword1")
    me_resp = client.get("/api/auth/me", headers=auth_headers(stu_token))
    assert me_resp.json()["must_change_password"] is True

    # Reusing current password fails
    same_pw = client.post(
        "/api/auth/password",
        headers=auth_headers(stu_token),
        json={"current_password": "InitPassword1", "new_password": "InitPassword1"},
    )
    assert same_pw.status_code == 400

    # Changing password clears must_change_password
    changed = client.post(
        "/api/auth/password",
        headers=auth_headers(stu_token),
        json={"current_password": "InitPassword1", "new_password": "StudentNew#99"},
    )
    assert changed.status_code == 200
    assert client.get("/api/auth/me", headers=auth_headers(stu_token)).json()["must_change_password"] is False

    # Admin resetting user password re-triggers must_change_password
    reset_resp = client.patch(
        f"/api/users/{uid}",
        headers=auth_headers(admin_token),
        json={"password": "TempReset#123"},
    )
    assert reset_resp.status_code == 200
    assert reset_resp.json()["must_change_password"] is True


def test_login_rate_limit_and_cors_whitelist(client):
    from app.config import get_settings

    settings = get_settings()
    origins = settings.get_cors_origins()
    assert "*" not in origins
    assert "http://localhost:8080" in origins
    assert "https://localhost:8444" in origins

    for _ in range(settings.login_rate_limit_max_attempts):
        bad = client.post("/api/auth/login", json={"username": "admin", "password": "wrong-password"})
        assert bad.status_code == 401

    blocked = client.post("/api/auth/login", json={"username": "admin", "password": "wrong-password"})
    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) >= 1
