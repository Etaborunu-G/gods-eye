
from threading import Lock

from fastapi import APIRouter, HTTPException, Query, Request

from app.models.telemetry import ObjectType, Telemetry


router = APIRouter(
    prefix="/telemetry",
    tags=["Telemetry"],
)


class TelemetryStore:

    def __init__(self):
        self.records: dict[str, Telemetry] = {}
        self.lock = Lock()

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

    with store.lock:
        records = sorted(
            store.records.values(),
            key=lambda item: item.object_id,
        )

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
