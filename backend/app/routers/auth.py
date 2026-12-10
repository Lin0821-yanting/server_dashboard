from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from ..auth import create_access_token, get_current_user, hash_password, verify_password
from ..config import get_settings
from ..database import get_db
from ..models import User
from ..schemas import ChangePasswordRequest, LoginRequest, TokenResponse, UserSummary
from ..services.audit import record_audit
from ..services.rate_limit import login_rate_limiter
from ..services.storage import storage_service

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def build_user_summary(user: User) -> UserSummary:
    """Build UserSummary including allocated container quotas and default-password warning."""
    settings = get_settings()
    summary = UserSummary.model_validate(user)
    summary.storage_used_gb = storage_service.get_user_storage_gb(user.username)
    summary.allocated_cpu_cores = round(sum(c.cpu_limit for c in user.containers), 2)
    summary.allocated_ram_gb = sum(c.ram_limit_gb for c in user.containers)
    summary.allocated_storage_gb = sum(c.storage_quota_gb for c in user.containers)
    is_default_admin_pw = (
        user.username == settings.default_admin_username
        and verify_password(settings.default_admin_password, user.password_hash)
    )
    summary.must_change_password = bool(user.must_change_password or is_default_admin_pw)
    return summary


def _extract_client_ip(request: Request) -> str:
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    client_ip = _extract_client_ip(request)
    wait_seconds = login_rate_limiter.check_blocked(
        client_ip,
        payload.username,
        max_attempts=settings.login_rate_limit_max_attempts,
        window_seconds=settings.login_rate_limit_window_seconds,
    )
    if wait_seconds > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(wait_seconds)},
            detail=f"登入失敗次數過多，請於 {wait_seconds} 秒後再試",
        )

    user = db.query(User).filter(User.username == payload.username).first()
    if not user or not verify_password(payload.password, user.password_hash):
        login_rate_limiter.record_failure(
            client_ip,
            payload.username,
            window_seconds=settings.login_rate_limit_window_seconds,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="帳號或密碼錯誤",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="此帳號已被停用，請聯繫實驗室管理員",
        )
    login_rate_limiter.reset_success(client_ip, payload.username)
    token = create_access_token(user)
    record_audit(db, user, "LOGIN", user.username, f"User logged in from {client_ip}")
    return TokenResponse(access_token=token, user=build_user_summary(user))


@router.get("/me", response_model=UserSummary)
def get_me(current_user: User = Depends(get_current_user)):
    return build_user_summary(current_user)


@router.post("/password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="目前密碼不正確")
    settings = get_settings()
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="新密碼不可與目前密碼相同，請設定新的安全密碼",
        )
    if (
        current_user.username == settings.default_admin_username
        and payload.new_password == settings.default_admin_password
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="新密碼不可與系統預設密碼相同，請設定安全的新密碼",
        )
    current_user.password_hash = hash_password(payload.new_password)
    current_user.must_change_password = False
    db.commit()
    record_audit(db, current_user, "CHANGE_PASSWORD", current_user.username, "Password updated")
    return {"message": "密碼已更新"}
