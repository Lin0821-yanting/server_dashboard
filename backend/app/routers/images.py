from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_admin
from ..database import get_db
from ..models import ImageTemplate, User
from ..schemas import ImageTemplateCreate, ImageTemplateOut
from ..services.audit import record_audit
from ..services.container_mgr import container_manager

router = APIRouter(prefix="/api/images", tags=["Images"])


@router.get("", response_model=list[ImageTemplateOut])
def list_images(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return db.query(ImageTemplate).order_by(ImageTemplate.id.asc()).all()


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
    return image


@router.post("/{image_id}/pull", response_model=ImageTemplateOut)
def pull_image(
    image_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    image = db.get(ImageTemplate, image_id)
    if not image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到映像檔模板")
    container_manager.pull_image(image.docker_image)
    image.is_pulled = True
    db.commit()
    db.refresh(image)
    record_audit(db, admin, "PULL_IMAGE", image.name, image.docker_image)
    return image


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
