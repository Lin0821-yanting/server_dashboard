from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import create_access_token, get_current_user, hash_password, verify_password
from ..database import get_db
from ..models import User
from ..schemas import ChangePasswordRequest, LoginRequest, TokenResponse, UserSummary
from ..services.audit import record_audit
from ..services.storage import storage_service

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == payload.username).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="帳號或密碼錯誤",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="此帳號已被停用，請聯繫實驗室管理員",
        )
    token = create_access_token(user)
    record_audit(db, user, "LOGIN", user.username, "User logged in")
    summary = UserSummary.model_validate(user)
    summary.storage_used_gb = storage_service.get_user_storage_gb(user.username)
    return TokenResponse(access_token=token, user=summary)


@router.get("/me", response_model=UserSummary)
def get_me(current_user: User = Depends(get_current_user)):
    summary = UserSummary.model_validate(current_user)
    summary.storage_used_gb = storage_service.get_user_storage_gb(current_user.username)
    return summary


@router.post("/password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="目前密碼不正確")
    current_user.password_hash = hash_password(payload.new_password)
    db.commit()
    record_audit(db, current_user, "CHANGE_PASSWORD", current_user.username, "Password updated")
    return {"message": "密碼已更新"}
