from conftest import auth_headers, login_token


def test_image_list_create_and_pull_status(client):
    admin_token = login_token(client, "admin", "admin123")

    list_resp = client.get("/api/images", headers=auth_headers(admin_token))
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert len(items) >= 1
    assert "pull_status" in items[0]
    assert "pull_progress" in items[0]
    assert "pull_error" in items[0]

    create_resp = client.post(
        "/api/images",
        headers=auth_headers(admin_token),
        json={
            "name": "Custom PyTorch Test",
            "docker_image": "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime",
            "description": "Test image",
            "has_ssh": True,
            "has_jupyter": True,
            "has_codeserver": False,
        },
    )
    assert create_resp.status_code == 201
    new_img = create_resp.json()
    assert new_img["pull_status"] == "idle"
    assert new_img["is_pulled"] is False

    pull_resp = client.post(
        f"/api/images/{new_img['id']}/pull",
        headers=auth_headers(admin_token),
    )
    assert pull_resp.status_code == 200
    pulled = pull_resp.json()
    assert pulled["is_pulled"] is True
    assert pulled["pull_status"] == "ready"


def test_sync_host_images_and_delete_with_host_flag(client, monkeypatch):
    from fastapi import HTTPException
    from app.services.container_mgr import container_manager

    admin_token = login_token(client, "admin", "admin123")

    sample_host_images = [
        {"docker_image": "qwen-vl-trainer:cuda12.8-torch2.8", "size_gb": 18.9},
        {"docker_image": "goharbor/harbor-core:v2.10.0", "size_gb": 0.17},
        {"docker_image": "server_dashboard-backend:latest", "size_gb": 0.2},
    ]
    monkeypatch.setattr(container_manager, "list_host_images", lambda: sample_host_images)
    monkeypatch.setattr(container_manager, "get_host_image_stats", lambda **_kw: (3, 19.27))
    monkeypatch.setattr(
        container_manager,
        "get_host_image_usage_map",
        lambda: {"qwen-vl-trainer:cuda12.8-torch2.8": ["user1"]},
    )

    summary_resp = client.get("/api/images/host-summary", headers=auth_headers(admin_token))
    assert summary_resp.status_code == 200
    assert summary_resp.json()["host_image_count"] == 3

    # Sync excluding infrastructure images
    sync_resp = client.post("/api/images/sync?include_infra=false", headers=auth_headers(admin_token))
    assert sync_resp.status_code == 200
    sync_data = sync_resp.json()
    assert sync_data["added"] == 1
    assert sync_data["skipped_infra"] == 2
    synced_tags = {img["docker_image"]: img for img in sync_data["images"]}
    assert "qwen-vl-trainer:cuda12.8-torch2.8" in synced_tags
    assert synced_tags["qwen-vl-trainer:cuda12.8-torch2.8"]["size_gb"] == 18.9
    assert synced_tags["qwen-vl-trainer:cuda12.8-torch2.8"]["used_by_containers"] == ["user1"]
    assert synced_tags["qwen-vl-trainer:cuda12.8-torch2.8"]["is_infra"] is False
    assert "goharbor/harbor-core:v2.10.0" not in synced_tags

    # Host summary now reports 1 in-use image
    summary_after = client.get("/api/images/host-summary", headers=auth_headers(admin_token))
    assert summary_after.json()["in_use_count"] == 1

    # Sync including infrastructure images
    sync_all = client.post("/api/images/sync?include_infra=true", headers=auth_headers(admin_token))
    assert sync_all.status_code == 200
    assert sync_all.json()["added"] == 2
    all_tags = {img["docker_image"]: img for img in sync_all.json()["images"]}
    assert all_tags["goharbor/harbor-core:v2.10.0"]["is_infra"] is True

    # Delete with remove_from_host=true propagates conflict if host container holds image
    qwen_id = synced_tags["qwen-vl-trainer:cuda12.8-torch2.8"]["id"]

    def _blocked(_docker_image: str):
        raise HTTPException(status_code=409, detail="image in use")

    monkeypatch.setattr(container_manager, "remove_host_image", _blocked)
    blocked_del = client.delete(
        f"/api/images/{qwen_id}?remove_from_host=true",
        headers=auth_headers(admin_token),
    )
    assert blocked_del.status_code == 409

    # When host remove succeeds, template is deleted
    removed_calls = []
    monkeypatch.setattr(container_manager, "remove_host_image", lambda img: removed_calls.append(img))
    ok_del = client.delete(
        f"/api/images/{qwen_id}?remove_from_host=true",
        headers=auth_headers(admin_token),
    )
    assert ok_del.status_code == 204
    assert removed_calls == ["qwen-vl-trainer:cuda12.8-torch2.8"]


def test_create_image_trims_whitespace_and_rejects_blank(client):
    admin_token = login_token(client, "admin", "admin123")

    blank_resp = client.post(
        "/api/images",
        headers=auth_headers(admin_token),
        json={
            "name": "   ",
            "docker_image": "python:3.12-slim",
            "description": "",
            "has_ssh": True,
            "has_jupyter": True,
            "has_codeserver": True,
        },
    )
    assert blank_resp.status_code == 422

    trimmed_resp = client.post(
        "/api/images",
        headers=auth_headers(admin_token),
        json={
            "name": "  Python 3.12 Slim  ",
            "docker_image": "  python:3.12-slim  ",
            "description": "  Lightweight test  ",
            "has_ssh": True,
            "has_jupyter": True,
            "has_codeserver": True,
        },
    )
    assert trimmed_resp.status_code == 201
    created = trimmed_resp.json()
    assert created["name"] == "Python 3.12 Slim"
    assert created["docker_image"] == "python:3.12-slim"
    assert created["description"] == "Lightweight test"
    assert created["build_source"] == "registry"


def test_custom_dockerfile_create_update_build_and_logs(client, monkeypatch):
    admin_token = login_token(client, "admin", "admin123")

    # Build endpoint rejects standard registry template without dockerfile_content
    list_resp = client.get("/api/images", headers=auth_headers(admin_token))
    preset_id = list_resp.json()[0]["id"]
    bad_build = client.post(f"/api/images/{preset_id}/build", headers=auth_headers(admin_token))
    assert bad_build.status_code == 400

    # Create a custom Dockerfile template
    df_v1 = "FROM python:3.12-slim\nRUN pip install --no-cache-dir numpy\n"
    created_resp = client.post(
        "/api/images",
        headers=auth_headers(admin_token),
        json={
            "name": "User1 Custom VLM",
            "docker_image": "lab-custom/user1-vlm:1.0",
            "description": "Custom packages",
            "has_ssh": True,
            "has_jupyter": True,
            "has_codeserver": True,
            "dockerfile_content": df_v1,
        },
    )
    assert created_resp.status_code == 201
    tpl = created_resp.json()
    assert tpl["build_source"] == "dockerfile"
    assert tpl["dockerfile_content"] == df_v1.strip()
    assert tpl["is_pulled"] is False

    # Build image from Dockerfile (simulation completes synchronously)
    build_resp = client.post(f"/api/images/{tpl['id']}/build", headers=auth_headers(admin_token))
    assert build_resp.status_code == 200
    built = build_resp.json()
    assert built["is_pulled"] is True
    assert built["pull_status"] == "ready"

    logs_resp = client.get(f"/api/images/{tpl['id']}/build-logs", headers=auth_headers(admin_token))
    assert logs_resp.status_code == 200
    logs = logs_resp.json()
    assert logs["docker_image"] == "lab-custom/user1-vlm:1.0"
    assert len(logs["lines"]) >= 1

    # Edit Dockerfile via PATCH resets is_pulled and saves new instructions
    df_v2 = "FROM python:3.12-slim\nRUN pip install --no-cache-dir numpy pandas\n"
    patch_resp = client.patch(
        f"/api/images/{tpl['id']}",
        headers=auth_headers(admin_token),
        json={
            "description": "Updated with pandas",
            "dockerfile_content": df_v2,
        },
    )
    assert patch_resp.status_code == 200
    updated = patch_resp.json()
    assert updated["description"] == "Updated with pandas"
    assert updated["dockerfile_content"] == df_v2.strip()
    assert updated["is_pulled"] is False

    # Build again so is_pulled=True, then change tag with remove_old_host_image=True
    from app.services.container_mgr import container_manager

    client.post(f"/api/images/{tpl['id']}/build", headers=auth_headers(admin_token))
    removed_old = []
    monkeypatch.setattr(container_manager, "remove_host_image", lambda tag: removed_old.append(tag))
    retag_resp = client.patch(
        f"/api/images/{tpl['id']}",
        headers=auth_headers(admin_token),
        json={
            "docker_image": "lab-custom/user1-vlm:2.0",
            "remove_old_host_image": True,
        },
    )
    assert retag_resp.status_code == 200
    assert retag_resp.json()["docker_image"] == "lab-custom/user1-vlm:2.0"
    assert removed_old == ["lab-custom/user1-vlm:1.0"]
