import asyncio
from typing import Literal
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_current_user_ws, require_admin
from ..database import SessionLocal, get_db
from ..models import NotificationSetting, User, utc_now
from ..schemas import (
    MetricHistoryOut,
    NotificationConfigOut,
    NotificationConfigUpdate,
    NotificationTestOut,
    StorageSummaryOut,
    WorkstationStatus,
)
from ..services.audit import record_audit
from ..services.monitor import resource_monitor
from ..services.notifier import alert_notifier
from ..services.storage import storage_service

router = APIRouter(prefix="/api/monitor", tags=["Monitoring"])


@router.get("/status", response_model=WorkstationStatus)
def get_status(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return resource_monitor.collect(db)


@router.get("/history", response_model=MetricHistoryOut)
def get_history(
    range: Literal["1h", "6h", "24h", "7d"] = Query(default="24h"),
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return resource_monitor.get_history(db, range_key=range)


@router.get("/storage", response_model=StorageSummaryOut)
def get_storage_summary(
    refresh: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return storage_service.build_summary(db, current_user, refresh=refresh)


@router.get("/notifications", response_model=NotificationConfigOut)
def get_notification_config(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    cfg = alert_notifier.get_effective_config(db)
    return NotificationConfigOut(
        webhook_url=cfg.webhook_url,
        smtp_host=cfg.smtp_host,
        smtp_port=cfg.smtp_port,
        smtp_username=cfg.smtp_username,
        smtp_password_set=bool(cfg.smtp_password),
        smtp_use_tls=cfg.smtp_use_tls,
        email_from=cfg.email_from,
        email_to=cfg.email_to,
        notify_gpu_idle=cfg.notify_gpu_idle,
        notify_storage_over=cfg.notify_storage_over,
    )


@router.put("/notifications", response_model=NotificationConfigOut)
def update_notification_config(
    payload: NotificationConfigUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    row = db.get(NotificationSetting, 1)
    if row is None:
        eff = alert_notifier.get_effective_config(db)
        row = NotificationSetting(
            id=1,
            webhook_url=eff.webhook_url,
            smtp_host=eff.smtp_host,
            smtp_port=eff.smtp_port,
            smtp_username=eff.smtp_username,
            smtp_password=eff.smtp_password,
            smtp_use_tls=eff.smtp_use_tls,
            email_from=eff.email_from,
            email_to=eff.email_to,
            notify_gpu_idle=eff.notify_gpu_idle,
            notify_storage_over=eff.notify_storage_over,
        )
        db.add(row)

    updates = payload.model_dump(exclude_unset=True)
    if "smtp_password" in updates:
        pw = updates.pop("smtp_password")
        if pw:
            row.smtp_password = pw
    for key, val in updates.items():
        setattr(row, key, val)
    row.updated_at = utc_now()
    db.commit()
    db.refresh(row)

    record_audit(
        db,
        admin,
        "UPDATE_NOTIFICATIONS",
        "notification_settings",
        f"webhook_set={bool(row.webhook_url)}, smtp_host={row.smtp_host or 'none'}",
    )
    return NotificationConfigOut(
        webhook_url=row.webhook_url,
        smtp_host=row.smtp_host,
        smtp_port=row.smtp_port,
        smtp_username=row.smtp_username,
        smtp_password_set=bool(row.smtp_password),
        smtp_use_tls=row.smtp_use_tls,
        email_from=row.email_from,
        email_to=row.email_to,
        notify_gpu_idle=row.notify_gpu_idle,
        notify_storage_over=row.notify_storage_over,
    )


@router.post("/notifications/test", response_model=NotificationTestOut)
def test_notification_config(
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    res = alert_notifier.send_test(db)
    record_audit(
        db,
        admin,
        "TEST_NOTIFICATIONS",
        "notification_settings",
        f"webhook_ok={res['webhook']['ok']}, email_ok={res['email']['ok']}",
    )
    return res


@router.websocket("/ws")
async def stream_status(websocket: WebSocket):
    token = websocket.query_params.get("token")
    db = SessionLocal()
    try:
        try:
            get_current_user_ws(token=token, db=db)
        except Exception:
            await websocket.close(code=4401)
            return

        await websocket.accept()
        while True:
            db.expire_all()
            snapshot = resource_monitor.collect(db)
            await websocket.send_json(snapshot.model_dump(mode="json"))
            await asyncio.sleep(2.0)
    except WebSocketDisconnect:
        pass
    finally:
        db.close()
