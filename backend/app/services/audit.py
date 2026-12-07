from sqlalchemy.orm import Session

from ..models import AuditLog, User


def record_audit(
    db: Session,
    actor: User | None,
    action: str,
    target: str,
    detail: str = "",
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor.id if actor else None,
        actor_username=actor.username if actor else "system",
        action=action,
        target=target,
        detail=detail,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry
