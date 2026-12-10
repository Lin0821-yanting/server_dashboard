from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import hash_password, require_admin
from ..database import get_db
from ..models import User
from ..schemas import UserCreate, UserSummary, UserUpdate
from ..services.audit import record_audit
from .auth import build_user_summary

router = APIRouter(prefix="/api/users", tags=["Users (Admin)"])


def _to_user_summary(user: User) -> UserSummary:
    return build_user_summary(user)


@router.get("", response_model=list[UserSummary])
def list_users(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.id.asc()).all()
    return [_to_user_summary(u) for u in users]


@router.post("", response_model=UserSummary, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    existing = db.query(User).filter(User.username == payload.username).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"使用者 '{payload.username}' 已存在")

    user = User(
        username=payload.username,
        display_name=payload.display_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        max_cpu_cores=payload.max_cpu_cores,
        max_ram_gb=payload.max_ram_gb,
        max_storage_gb=payload.max_storage_gb,
        allow_gpu=payload.allow_gpu,
        must_change_password=payload.must_change_password,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    record_audit(
        db,
        admin,
        "CREATE_USER",
        user.username,
        f"role={user.role}, cpu={user.max_cpu_cores}, ram={user.max_ram_gb}GB, gpu={user.allow_gpu}",
    )
    return _to_user_summary(user)


@router.patch("/{user_id}", response_model=UserSummary)
def update_user(
    user_id: int,
    payload: UserUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到目標使用者")

    if user.id == admin.id and payload.is_active is False:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="無法停用目前登入的管理者帳號")
    if user.id == admin.id and payload.role == "user":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="無法降級目前登入的管理者權限")

    updates = payload.model_dump(exclude_unset=True)
    updated_keys = list(updates.keys())
    if "password" in updates:
        password = updates.pop("password")
        if password:
            user.password_hash = hash_password(password)
            if "must_change_password" not in updates and user.id != admin.id:
                user.must_change_password = True

    for key, value in updates.items():
        setattr(user, key, value)

    db.commit()
    db.refresh(user)
    record_audit(
        db,
        admin,
        "UPDATE_USER",
        user.username,
        (
            f"fields={updated_keys}, cpu={user.max_cpu_cores}, "
            f"ram={user.max_ram_gb}GB, storage={user.max_storage_gb}GB, gpu={user.allow_gpu}"
        ),
    )
    return _to_user_summary(user)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到目標使用者")
    if user.id == admin.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="無法刪除目前登入的管理者帳號")
    if user.containers:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="該使用者仍有配發的容器，請先刪除或回收其容器",
        )
    username = user.username
    db.delete(user)
    db.commit()
    record_audit(db, admin, "DELETE_USER", username, "Deleted user account")
