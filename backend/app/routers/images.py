from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_admin
from ..database import get_db
from ..models import ImageTemplate, User
from ..schemas import (
    ImageBuildLogsOut,
    ImageHostSummaryOut,
    ImageSyncOut,
    ImageTemplateCreate,
    ImageTemplateOut,
    ImageTemplateUpdate,
)
from ..services.audit import record_audit
from ..services.container_mgr import container_manager

router = APIRouter(prefix="/api/images", tags=["Images"])

INFRA_IMAGE_PREFIXES = (
    "goharbor/",
    "server_dashboard-",
    "nginx:",
    "hello-world:",
    "gdms_tool/",
)


def _is_infra_image(docker_image: str) -> bool:
    return docker_image.startswith(INFRA_IMAGE_PREFIXES)


def _derive_template_name(docker_image: str, existing_names: set[str]) -> str:
    parts = docker_image.split("/")
    base = "/".join(parts[-2:]) if len(parts) >= 2 else parts[0]
    candidate = base[:120]
    if candidate not in existing_names:
        return candidate
    idx = 2
    while f"{candidate[:110]} ({idx})" in existing_names:
        idx += 1
    return f"{candidate[:110]} ({idx})"


def _to_image_out(
    img: ImageTemplate,
    host_usage_map: dict[str, list[str]] | None = None,
) -> ImageTemplateOut:
    state = container_manager.get_image_pull_state(img.docker_image, img.is_pulled)
    used_names: list[str] = [c.name for c in img.containers]
    if host_usage_map:
        for cname in host_usage_map.get(img.docker_image, []):
            if cname not in used_names:
                used_names.append(cname)
    return ImageTemplateOut(
        id=img.id,
        name=img.name,
        docker_image=img.docker_image,
        description=img.description,
        has_ssh=img.has_ssh,
        has_jupyter=img.has_jupyter,
        has_codeserver=img.has_codeserver,
        is_pulled=img.is_pulled,
        size_gb=img.size_gb,
        dockerfile_content=img.dockerfile_content,
        build_source="dockerfile" if (img.dockerfile_content and img.dockerfile_content.strip()) else "registry",
        is_infra=_is_infra_image(img.docker_image),
        used_by_containers=sorted(used_names),
        pull_status=state["pull_status"],
        pull_progress=state["pull_progress"],
        pull_percent=state["pull_percent"],
        pull_error=state["pull_error"],
        created_at=img.created_at,
    )


@router.get("", response_model=list[ImageTemplateOut])
def list_images(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = db.query(ImageTemplate).order_by(ImageTemplate.id.asc()).all()
    if container_manager.get_mode() == "real":
        changed = False
        for img in items:
            exists = container_manager.image_exists(img.docker_image)
            if img.is_pulled != exists:
                img.is_pulled = exists
                changed = True
            if exists and img.size_gb is None:
                img.size_gb = container_manager.get_image_size_gb(img.docker_image)
                changed = True
        if changed:
            db.commit()
    usage_map = container_manager.get_host_image_usage_map()
    return [_to_image_out(img, usage_map) for img in items]


@router.get("/host-summary", response_model=ImageHostSummaryOut)
def get_host_image_summary(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = db.query(ImageTemplate).all()
    ready_count = sum(1 for i in items if i.is_pulled)
    usage_map = container_manager.get_host_image_usage_map()
    in_use_count = sum(
        1 for i in items if i.containers or usage_map.get(i.docker_image)
    )
    host_count, host_total_size_gb = container_manager.get_host_image_stats(
        fallback_count=ready_count
    )
    mode = "real" if container_manager.get_mode() == "real" else "simulation"
    return ImageHostSummaryOut(
        mode=mode,
        host_image_count=host_count,
        host_total_size_gb=host_total_size_gb,
        managed_count=len(items),
        ready_count=ready_count,
        in_use_count=in_use_count,
    )


@router.post("/sync", response_model=ImageSyncOut)
def sync_host_images(
    include_infra: bool = Query(default=True),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    host_images = container_manager.list_host_images()
    existing_items = db.query(ImageTemplate).all()
    by_docker_image = {img.docker_image: img for img in existing_items}
    existing_names = {img.name for img in existing_items}

    added = 0
    updated = 0
    skipped_infra = 0

    for entry in host_images:
        docker_image = entry["docker_image"]
        size_gb = entry.get("size_gb")

        if docker_image in by_docker_image:
            existing = by_docker_image[docker_image]
            if not existing.is_pulled or existing.size_gb != size_gb:
                existing.is_pulled = True
                existing.size_gb = size_gb
                updated += 1
            continue

        if not include_infra and _is_infra_image(docker_image):
            skipped_infra += 1
            continue

        new_name = _derive_template_name(docker_image, existing_names)
        existing_names.add(new_name)
        tpl = ImageTemplate(
            name=new_name,
            docker_image=docker_image,
            description="從工作站本機 Docker 同步匯入的映像檔",
            has_ssh=True,
            has_jupyter=True,
            has_codeserver=True,
            is_pulled=True,
            size_gb=size_gb,
        )
        db.add(tpl)
        by_docker_image[docker_image] = tpl
        added += 1

    db.commit()
    all_items = db.query(ImageTemplate).order_by(ImageTemplate.id.asc()).all()
    host_count, _ = container_manager.get_host_image_stats(
        fallback_count=sum(1 for i in all_items if i.is_pulled)
    )
    record_audit(
        db,
        admin,
        "SYNC_IMAGES",
        "host_docker",
        f"added={added}, updated={updated}, skipped_infra={skipped_infra}",
    )
    usage_map = container_manager.get_host_image_usage_map()
    return ImageSyncOut(
        added=added,
        updated=updated,
        skipped_infra=skipped_infra,
        host_image_count=host_count,
        images=[_to_image_out(img, usage_map) for img in all_items],
    )


@router.post("", response_model=ImageTemplateOut, status_code=status.HTTP_201_CREATED)
def create_image(
    payload: ImageTemplateCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    clean_name = payload.name.strip()
    clean_tag = payload.docker_image.strip()
    clean_desc = payload.description.strip()
    clean_df = payload.dockerfile_content.strip() if payload.dockerfile_content else ""
    if not clean_name or not clean_tag:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="模板名稱與 Docker Image Tag 不可為空白",
        )

    existing = db.query(ImageTemplate).filter(ImageTemplate.name == clean_name).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"映像檔名稱 '{clean_name}' 已存在")

    exists_on_host = (
        container_manager.image_exists(clean_tag)
        if (not clean_df and container_manager.get_mode() == "real")
        else False
    )
    size_gb = (
        container_manager.get_image_size_gb(clean_tag)
        if exists_on_host
        else None
    )
    data = payload.model_dump()
    data["name"] = clean_name
    data["docker_image"] = clean_tag
    data["description"] = clean_desc
    data["dockerfile_content"] = clean_df or None
    image = ImageTemplate(
        **data,
        is_pulled=exists_on_host,
        size_gb=size_gb,
    )
    db.add(image)
    db.commit()
    db.refresh(image)
    record_audit(
        db,
        admin,
        "CREATE_IMAGE",
        image.name,
        f"{image.docker_image} ({'dockerfile' if image.dockerfile_content else 'registry'})",
    )
    return _to_image_out(image)


@router.patch("/{image_id}", response_model=ImageTemplateOut)
def update_image(
    image_id: int,
    payload: ImageTemplateUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    image = db.get(ImageTemplate, image_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到映像檔模板")

    if payload.name is not None:
        clean_name = payload.name.strip()
        if len(clean_name) < 2:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="模板名稱至少 2 字元")
        dup = (
            db.query(ImageTemplate)
            .filter(ImageTemplate.name == clean_name, ImageTemplate.id != image_id)
            .first()
        )
        if dup:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"映像檔名稱 '{clean_name}' 已存在")
        image.name = clean_name

    old_tag = image.docker_image
    old_was_pulled = image.is_pulled
    tag_changed = False

    if payload.docker_image is not None:
        clean_tag = payload.docker_image.strip()
        if len(clean_tag) < 2:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Docker Image Tag 不可為空白")
        if clean_tag != image.docker_image:
            if payload.remove_old_host_image and image.containers:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"仍有容器使用舊映像檔 '{old_tag}'，無法刪除舊實體檔案",
                )
            tag_changed = True
            image.docker_image = clean_tag
            image.is_pulled = False
            image.size_gb = None

    if payload.description is not None:
        image.description = payload.description.strip()
    if payload.has_ssh is not None:
        image.has_ssh = payload.has_ssh
    if payload.has_jupyter is not None:
        image.has_jupyter = payload.has_jupyter
    if payload.has_codeserver is not None:
        image.has_codeserver = payload.has_codeserver
    if payload.dockerfile_content is not None:
        clean_df = payload.dockerfile_content.strip()
        next_df = clean_df or None
        if next_df != image.dockerfile_content:
            image.dockerfile_content = next_df
            if next_df is not None:
                image.is_pulled = False

    if tag_changed and payload.remove_old_host_image and old_was_pulled:
        container_manager.remove_host_image(old_tag)

    db.commit()
    db.refresh(image)
    record_audit(
        db,
        admin,
        "UPDATE_IMAGE",
        image.name,
        f"{image.docker_image} ({'dockerfile' if image.dockerfile_content else 'registry'})",
    )
    usage_map = container_manager.get_host_image_usage_map()
    return _to_image_out(image, usage_map)


def _trigger_image_prepare(image: ImageTemplate, admin: User, db: Session) -> ImageTemplateOut:
    if image.dockerfile_content and image.dockerfile_content.strip():
        completed_sync = container_manager.build_image(
            image.docker_image, image.dockerfile_content
        )
        action = "BUILD_IMAGE"
    else:
        completed_sync = container_manager.pull_image(image.docker_image)
        action = "PULL_IMAGE"

    if completed_sync:
        image.is_pulled = True
        if container_manager.get_mode() == "real":
            image.size_gb = container_manager.get_image_size_gb(image.docker_image)
    else:
        image.is_pulled = (
            False
            if (image.dockerfile_content and image.dockerfile_content.strip())
            else container_manager.image_exists(image.docker_image)
        )
    db.commit()
    db.refresh(image)
    record_audit(db, admin, action, image.name, image.docker_image)
    usage_map = container_manager.get_host_image_usage_map()
    return _to_image_out(image, usage_map)


@router.post("/{image_id}/pull", response_model=ImageTemplateOut)
def pull_image(
    image_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    image = db.get(ImageTemplate, image_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到映像檔模板")
    return _trigger_image_prepare(image, admin, db)


@router.post("/{image_id}/build", response_model=ImageTemplateOut)
def build_image(
    image_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    image = db.get(ImageTemplate, image_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到映像檔模板")
    if not (image.dockerfile_content and image.dockerfile_content.strip()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="此模板未設定自訂 Dockerfile，請使用 Pull 下載或先編輯新增 Dockerfile",
        )
    return _trigger_image_prepare(image, admin, db)


@router.get("/{image_id}/build-logs", response_model=ImageBuildLogsOut)
def get_image_build_logs(
    image_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    image = db.get(ImageTemplate, image_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到映像檔模板")
    state = container_manager.get_image_pull_state(image.docker_image, image.is_pulled)
    return ImageBuildLogsOut(
        docker_image=image.docker_image,
        pull_status=state["pull_status"],
        lines=container_manager.get_image_build_logs(image.docker_image),
        error=state["pull_error"],
    )


@router.delete("/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_image(
    image_id: int,
    remove_from_host: bool = Query(default=False),
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    image = db.get(ImageTemplate, image_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到映像檔模板")
    if image.containers:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="仍有容器使用此映像檔模板，無法刪除",
        )
    if remove_from_host:
        container_manager.remove_host_image(image.docker_image)
    name = image.name
    docker_image = image.docker_image
    db.delete(image)
    db.commit()
    record_audit(
        db,
        admin,
        "DELETE_IMAGE",
        name,
        f"docker_image={docker_image}, remove_from_host={remove_from_host}",
    )
