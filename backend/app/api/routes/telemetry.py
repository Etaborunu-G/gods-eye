
import asyncio
from threading import Lock

from fastapi import APIRouter, HTTPException, Query, Request, WebSocket, WebSocketDisconnect

from app.models.telemetry import ObjectType, Telemetry


router = APIRouter(
    prefix="/telemetry",
    tags=["Telemetry"],
)


class TelemetryStore:

    def __init__(self):
        self.records: dict[str, Telemetry] = {}
        self.lock = Lock()

    def snapshot(self) -> list[Telemetry]:
        with self.lock:
            return sorted(self.records.values(), key=lambda item: item.object_id)

    def upsert(self, payload: Telemetry) -> Telemetry:
        with self.lock:
            previous = self.records.get(
                payload.object_id
            )

            if previous and (
                previous.timestamp > payload.timestamp
                or previous.object_type != payload.object_type
            ):
                raise HTTPException(
                    409,
                    "Stale telemetry or conflicting object type",
                )

            if (
                previous is None
                and len(self.records) >= 10000
            ):
                raise HTTPException(
                    503,
                    "Telemetry capacity reached",
                )

            self.records[payload.object_id] = payload

        return payload


@router.post("", response_model=Telemetry)
def ingest(payload: Telemetry, request: Request):
    store = request.app.state.telemetry

    return store.upsert(payload)


@router.get("", response_model=list[Telemetry])
def list_telemetry(
    request: Request,
    object_type: ObjectType | None = None,
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
):
    store = request.app.state.telemetry

    records = store.snapshot()

    return [
        item
        for item in records
        if object_type is None
        or item.object_type == object_type
    ][offset:offset + limit]


@router.get("/{object_id}", response_model=Telemetry)
def get_telemetry(object_id: str, request: Request):
    store = request.app.state.telemetry

    with store.lock:
        record = store.records.get(object_id)

    if record is None:
        raise HTTPException(
            404,
            "Object not found",
        )

    return record


# A bounded, read-only stream of authoritative latest-state snapshots.
# A fixed interval coalesces UDP bursts, avoids a queue per client and
# doubles as a heartbeat even when no simulator is running.
STREAM_INTERVAL_SECONDS = 1.0
STREAM_SEND_TIMEOUT_SECONDS = 5.0


@router.websocket("/stream")
async def stream_telemetry(websocket: WebSocket):
    # CORS middleware does not validate WebSocket origins. Permit the
    # same local browser origins as the REST API; non-browser clients
    # may omit Origin. The prototype server must remain loopback-only.
    origin = websocket.headers.get("origin")
    if origin is not None and origin not in websocket.app.state.allowed_origins:
        await websocket.close(code=1008)
        return

    await websocket.accept()
    store = websocket.app.state.telemetry

    try:
        while True:
            snapshot = store.snapshot()
            await asyncio.wait_for(
                websocket.send_json({
                    "type": "snapshot",
                    "records": [record.model_dump(mode="json") for record in snapshot],
                }),
                timeout=STREAM_SEND_TIMEOUT_SECONDS,
            )

            try:
                message = await asyncio.wait_for(
                    websocket.receive(),
                    timeout=STREAM_INTERVAL_SECONDS,
                )
            except asyncio.TimeoutError:
                continue

            if message["type"] == "websocket.disconnect":
                return

            # The stream is server-to-client only. Ingestion stays on the
            # existing UDP/HTTP endpoints, not on this WebSocket.
            await websocket.close(code=1008)
            return

    except (WebSocketDisconnect, OSError):
        return
    except asyncio.TimeoutError:
        await websocket.close(code=1011)
