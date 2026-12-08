import math
from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..auth import require_admin
from ..database import get_db
from ..models import AuditLog, User
from ..schemas import AuditLogOut, AuditLogPageOut

router = APIRouter(prefix="/api/audit", tags=["Audit Logs (Admin)"])


@router.get("", response_model=list[AuditLogOut])
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return db.query(AuditLog).order_by(AuditLog.id.desc()).limit(limit).all()


@router.get("/paged", response_model=AuditLogPageOut)
def list_audit_logs_paged(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    user: str | None = Query(default=None),
    action: str | None = Query(default=None),
    q: str | None = Query(default=None),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(AuditLog)

    if user and user.strip():
        u = user.strip()
        query = query.filter(
            or_(
                AuditLog.actor_username == u,
                AuditLog.target == u,
                AuditLog.detail.contains(f"owner={u},"),
                AuditLog.detail == f"owner={u}",
            )
        )

    if action and action.strip():
        query = query.filter(AuditLog.action == action.strip())

    if q and q.strip():
        term = q.strip()
        query = query.filter(
            or_(
                AuditLog.actor_username.ilike(f"%{term}%"),
                AuditLog.action.ilike(f"%{term}%"),
                AuditLog.target.ilike(f"%{term}%"),
                AuditLog.detail.ilike(f"%{term}%"),
            )
        )

    total = query.count()
    total_pages = max(1, math.ceil(total / page_size))
    safe_page = min(page, total_pages)
    offset = (safe_page - 1) * page_size

    items = (
        query.order_by(AuditLog.id.desc())
        .offset(offset)
        .limit(page_size)
        .all()
    )

    known_users = {row[0] for row in db.query(User.username).all()}
    known_users.update(row[0] for row in db.query(AuditLog.actor_username).distinct().all())
    known_actions = sorted(row[0] for row in db.query(AuditLog.action).distinct().all())

    return AuditLogPageOut(
        items=[AuditLogOut.model_validate(item) for item in items],
        total=total,
        page=safe_page,
        page_size=page_size,
        total_pages=total_pages,
        users=sorted(known_users),
        actions=known_actions,
    )
