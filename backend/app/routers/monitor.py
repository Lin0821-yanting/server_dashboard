import asyncio
from typing import Literal
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_current_user_ws
from ..database import SessionLocal, get_db
from ..models import User
from ..schemas import MetricHistoryOut, StorageSummaryOut, WorkstationStatus
from ..services.monitor import resource_monitor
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
