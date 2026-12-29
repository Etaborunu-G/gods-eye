from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from app.main import create_app


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr("app.api.routes.telemetry.STREAM_INTERVAL_SECONDS", 0.02)
    with TestClient(create_app()) as client:
        yield client


def payload(**changes):
    return {
        "object_id": "SAT-001", "object_type": "satellite",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "latitude": 43.9, "longitude": -78.8, "altitude_m": 550000,
        "speed_mps": 7600, "heading_deg": 90,
    } | changes


def test_stream_initial_snapshot_includes_existing_records(client):
    client.post("/telemetry", json=payload())
    with client.websocket_connect("/telemetry/stream", headers={"Origin": "http://localhost:5173"}) as ws:
        assert ws.receive_json() == {
            "type": "snapshot", "records": client.get("/telemetry").json(),
        }


def test_stream_updates_after_valid_ingestion_and_ignores_rejected_data(client):
    record = payload()
    with client.websocket_connect("/telemetry/stream") as ws:
        assert ws.receive_json() == {"type": "snapshot", "records": []}
        assert client.post("/telemetry", json=record).status_code == 200
        for _ in range(20):
            records = ws.receive_json()["records"]
            if records:
                assert records[0]["longitude"] == -78.8
                break
        else:
            pytest.fail("Ingested record not delivered")
        assert client.post("/telemetry", json=record | {"longitude": -77}).status_code == 200
        assert client.post("/telemetry", json=record | {"latitude": 999}).status_code == 422
        assert client.post("/telemetry", json=record | {"timestamp": "2000-01-01T00:00:00Z"}).status_code == 409
        for _ in range(10):
            snapshot = ws.receive_json()
            if snapshot["records"][0]["longitude"] == -77:
                break
        else:
            pytest.fail("Valid update not delivered")
        assert snapshot["records"][0]["latitude"] == 43.9


def test_empty_heartbeat_and_reconnect(client):
    with client.websocket_connect("/telemetry/stream") as ws:
        assert ws.receive_json() == ws.receive_json() == {"type": "snapshot", "records": []}
    client.post("/telemetry", json=payload())
    with client.websocket_connect("/telemetry/stream") as ws:
        assert len(ws.receive_json()["records"]) == 1


def test_stream_rejects_untrusted_browser_origin(client):
    with pytest.raises(WebSocketDisconnect) as error:
        with client.websocket_connect("/telemetry/stream", headers={"Origin": "https://untrusted.example"}):
            pass
    assert error.value.code == 1008


def test_stream_does_not_accept_ingestion(client):
    with client.websocket_connect("/telemetry/stream") as ws:
        ws.receive_json()
        ws.send_json(payload())
        with pytest.raises(WebSocketDisconnect) as error:
            ws.receive_json()
        assert error.value.code == 1008
    assert client.get("/telemetry").json() == []
