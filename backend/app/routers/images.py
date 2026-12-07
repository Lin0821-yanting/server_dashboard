from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_admin
from ..database import get_db
from ..models import ImageTemplate, User
from ..schemas import ImageTemplateCreate, ImageTemplateOut
from ..services.audit import record_audit
from ..services.container_mgr import container_manager

router = APIRouter(prefix="/api/images", tags=["Images"])


def _to_image_out(img: ImageTemplate) -> ImageTemplateOut:
    state = container_manager.get_image_pull_state(img.docker_image, img.is_pulled)
    return ImageTemplateOut(
        id=img.id,
        name=img.name,
        docker_image=img.docker_image,
        description=img.description,
        has_ssh=img.has_ssh,
        has_jupyter=img.has_jupyter,
        has_codeserver=img.has_codeserver,
        is_pulled=img.is_pulled,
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
        if changed:
            db.commit()
    return [_to_image_out(img) for img in items]


@router.post("", response_model=ImageTemplateOut, status_code=status.HTTP_201_CREATED)
def create_image(
    payload: ImageTemplateCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = db.query(ImageTemplate).filter(ImageTemplate.name == payload.name).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"映像檔名稱 '{payload.name}' 已存在")

    image = ImageTemplate(**payload.model_dump(), is_pulled=False)
    db.add(image)
    db.commit()
    db.refresh(image)
    record_audit(db, admin, "CREATE_IMAGE", image.name, image.docker_image)
    return _to_image_out(image)


@router.post("/{image_id}/pull", response_model=ImageTemplateOut)
def pull_image(
    image_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    image = db.get(ImageTemplate, image_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到映像檔模板")
    completed_sync = container_manager.pull_image(image.docker_image)
    image.is_pulled = completed_sync or container_manager.image_exists(image.docker_image)
    db.commit()
    db.refresh(image)
    record_audit(db, admin, "PULL_IMAGE", image.name, image.docker_image)
    return _to_image_out(image)


@router.delete("/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_image(
    image_id: int,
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
    name = image.name
    db.delete(image)
    db.commit()
    record_audit(db, admin, "DELETE_IMAGE", name, "Removed image template")
