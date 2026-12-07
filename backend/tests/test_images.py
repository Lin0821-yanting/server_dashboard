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
