import pytest
from fastapi.testclient import TestClient
from app.main import create_app

@pytest.fixture
def client():
    with TestClient(create_app()) as c:
        yield c

def payload(**changes):
    return dict(object_id="SAT-001", object_type="satellite", timestamp="2026-10-29T12:00:00Z", latitude=43.9, longitude=-78.8, altitude_m=550000, speed_mps=7600, heading_deg=90) | changes

def test_health(client):
    assert client.get("/health").json()["status"] == "online"

def test_ingestion_and_lookup(client):
    assert client.post("/telemetry", json=payload()).status_code == 200
    assert client.get("/telemetry/SAT-001").json()["object_id"] == "SAT-001"

@pytest.mark.parametrize("changes", [{"latitude": 120}, {"longitude": 181}, {"heading_deg": 360}, {"speed_mps": -1}, {"object_type": "unknown"}, {"timestamp": "2026-10-29T12:00:00"}, {"object_id": " "}])
def test_invalid(client, changes):
    assert client.post("/telemetry", json=payload(**changes)).status_code == 422
    assert client.get("/telemetry").json() == []

def test_filter_and_pagination(client):
    client.post("/telemetry", json=payload())
    client.post("/telemetry", json=payload(object_id="SHIP-001", object_type="ship"))
    assert len(client.get("/telemetry?object_type=ship").json()) == 1
    assert len(client.get("/telemetry?limit=1&offset=1").json()) == 1

def test_missing(client):
    assert client.get("/telemetry/missing").status_code == 404

def test_updates(client):
    client.post("/telemetry", json=payload())
    assert client.post("/telemetry", json=payload(latitude=44)).status_code == 200
    assert client.get("/telemetry/SAT-001").json()["latitude"] == 44
    assert client.post("/telemetry", json=payload(timestamp="2026-10-29T11:00:00Z")).status_code == 409

def test_cors(client):
    response = client.options("/telemetry", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"
