import asyncio
from datetime import datetime, timezone
import threading
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_current_user_ws, require_admin
from ..database import SessionLocal, get_db
from ..models import ContainerInstance, User
from ..schemas import ContainerCreate, ContainerOut, ContainerStatsOut, ContainerUpdate
from ..services.audit import record_audit
from ..services.container_mgr import container_manager

router = APIRouter(prefix="/api/containers", tags=["Containers"])


def _get_accessible_container(db: Session, container_id: int, current_user: User) -> ContainerInstance:
    instance = db.get(ContainerInstance, container_id)
    if not instance:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到指定的容器")
    if current_user.role != "admin" and instance.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="無權限操作其他使用者的容器")
    return instance


@router.get("", response_model=list[ContainerOut])
def list_containers(
    all_users: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    container_manager.reconcile_if_needed(db)
    query = db.query(ContainerInstance)
    if current_user.role != "admin" or not all_users:
        query = query.filter(ContainerInstance.user_id == current_user.id)
    items = query.order_by(ContainerInstance.id.desc()).all()
    return [container_manager.to_schema(c) for c in items]


@router.get("/{container_id}", response_model=ContainerOut)
def get_container(
    container_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    container_manager.reconcile_if_needed(db)
    instance = _get_accessible_container(db, container_id, current_user)
    return container_manager.to_schema(instance)


@router.post("", response_model=ContainerOut, status_code=status.HTTP_201_CREATED)
def create_container(
    payload: ContainerCreate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    instance = container_manager.create_container(db, payload)
    record_audit(
        db,
        admin,
        "CREATE_CONTAINER",
        instance.name,
        f"owner={instance.owner.username}, cpu={instance.cpu_limit}, ram={instance.ram_limit_gb}GB, gpu={instance.gpu_mode}",
    )
    return container_manager.to_schema(instance)


@router.patch("/{container_id}", response_model=ContainerOut)
def update_container(
    container_id: int,
    payload: ContainerUpdate,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    instance = db.get(ContainerInstance, container_id)
    if not instance:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到指定的容器")
    updated = container_manager.update_container(db, instance, payload)
    record_audit(
        db,
        admin,
        "UPDATE_CONTAINER",
        updated.name,
        (
            f"cpu={updated.cpu_limit}, ram={updated.ram_limit_gb}GB, "
            f"storage={updated.storage_quota_gb}GB, gpu={updated.gpu_mode}"
        ),
    )
    return container_manager.to_schema(updated)


@router.post("/{container_id}/start", response_model=ContainerOut)
def start_container(
    container_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    instance = _get_accessible_container(db, container_id, current_user)
    updated = container_manager.start_container(db, instance)
    record_audit(db, current_user, "START_CONTAINER", updated.name, f"gpu_mode={updated.gpu_mode}")
    return container_manager.to_schema(updated)


@router.post("/{container_id}/stop", response_model=ContainerOut)
def stop_container(
    container_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    instance = _get_accessible_container(db, container_id, current_user)
    updated = container_manager.stop_container(db, instance)
    record_audit(db, current_user, "STOP_CONTAINER", updated.name, "")
    return container_manager.to_schema(updated)


@router.post("/{container_id}/restart", response_model=ContainerOut)
def restart_container(
    container_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    instance = _get_accessible_container(db, container_id, current_user)
    updated = container_manager.restart_container(db, instance)
    record_audit(db, current_user, "RESTART_CONTAINER", updated.name, "")
    return container_manager.to_schema(updated)


@router.get("/{container_id}/stats", response_model=ContainerStatsOut)
def get_container_stats(
    container_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    instance = _get_accessible_container(db, container_id, current_user)
    return container_manager.get_container_stats(instance)


@router.get("/{container_id}/logs")
def get_container_logs(
    container_id: int,
    tail: int = Query(default=120, ge=10, le=1000),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    instance = _get_accessible_container(db, container_id, current_user)
    return {"container_name": instance.name, "logs": container_manager.get_logs(instance, tail=tail)}


@router.websocket("/{container_id}/logs/ws")
async def stream_container_logs(websocket: WebSocket, container_id: int):
    token = websocket.query_params.get("token")
    try:
        tail = max(10, min(500, int(websocket.query_params.get("tail", "150"))))
    except ValueError:
        tail = 150

    db = SessionLocal()
    try:
        try:
            user = get_current_user_ws(token=token, db=db)
        except Exception:
            await websocket.close(code=4401)
            return

        instance = db.get(ContainerInstance, container_id)
        if not instance:
            await websocket.close(code=4404)
            return
        if user.role != "admin" and instance.user_id != user.id:
            await websocket.close(code=4403)
            return

        cname = instance.name
        cstatus = instance.status
        docker_c = container_manager.get_live_docker_container(instance)
        initial_text = "" if docker_c is not None else container_manager.get_logs(instance, tail=tail)
    finally:
        db.close()

    await websocket.accept()
    if docker_c is not None:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[str | None] = asyncio.Queue()
        stop_event = threading.Event()

        def _reader() -> None:
            try:
                for chunk in docker_c.logs(stream=True, follow=True, tail=tail):
                    if stop_event.is_set():
                        break
                    text = chunk.decode("utf-8", errors="replace")
                    if text:
                        loop.call_soon_threadsafe(queue.put_nowait, text)
            except Exception as exc:
                loop.call_soon_threadsafe(queue.put_nowait, f"\n[Log stream closed: {exc}]\n")
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, None)

        threading.Thread(target=_reader, daemon=True).start()
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                lines = item.splitlines()
                if lines:
                    await websocket.send_json({"type": "append", "lines": lines})
        except WebSocketDisconnect:
            pass
        finally:
            stop_event.set()
        return

    # Simulation fallback log stream
    try:
        await websocket.send_json(
            {"type": "snapshot", "lines": initial_text.splitlines() if initial_text else []}
        )
        step = 0
        while True:
            await asyncio.sleep(2.5)
            step += 1
            if cstatus == "running":
                ts = datetime.now(timezone.utc).strftime("%H:%M:%S")
                await websocket.send_json(
                    {
                        "type": "append",
                        "lines": [
                            f"[{ts}] [{cname}] heartbeat: worker alive · step={step} · gpu_mem_ok"
                        ],
                    }
                )
    except WebSocketDisconnect:
        pass


@router.delete("/{container_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_container(
    container_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    instance = db.get(ContainerInstance, container_id)
    if not instance:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="找不到指定的容器")
    name = instance.name
    owner = instance.owner.username
    container_manager.delete_container(db, instance)
    record_audit(db, admin, "DELETE_CONTAINER", name, f"owner={owner}")
