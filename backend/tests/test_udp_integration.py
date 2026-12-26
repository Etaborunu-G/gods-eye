
import json
import socket
import struct
import time

from pathlib import Path

import pytest

from fastapi.testclient import TestClient

from app.main import create_app


VECTOR_PATH = (
    Path(__file__).resolve().parents[2]
    / "protocol"
    / "test_vectors"
    / "telemetry_v1.json"
)


@pytest.fixture
def valid_packet():
    data = json.loads(
        VECTOR_PATH.read_text(encoding="utf-8")
    )

    return bytes.fromhex(
        data["vectors"][0]["expected_hex"]
    )


@pytest.fixture
def running_backend():
    app = create_app(
        enable_udp=True,
        udp_port=0,
    )

    with TestClient(app) as client:
        transport = app.state.udp_transport

        address = transport.get_extra_info(
            "sockname"
        )

        yield app, client, address


def wait_until(predicate, timeout=3.0):
    deadline = time.monotonic() + timeout

    while time.monotonic() < deadline:
        if predicate():
            return

        time.sleep(0.01)

    raise AssertionError(
        "Timed out waiting for expected state"
    )


def send_packet(packet, address):
    with socket.socket(
        socket.AF_INET,
        socket.SOCK_DGRAM,
    ) as sender:
        return sender.sendto(packet, address)


def create_packet(
    original,
    sequence=None,
    timestamp=None,
    latitude=None,
    object_type=None,
):
    packet = bytearray(original)

    if sequence is not None:
        struct.pack_into(
            ">Q", packet, 8, sequence
        )

    if timestamp is not None:
        struct.pack_into(
            ">Q", packet, 16, timestamp
        )

    if latitude is not None:
        struct.pack_into(
            ">d", packet, 24, latitude
        )

    if object_type is not None:
        packet[5] = object_type

    return bytes(packet)


def test_udp_enabled_on_startup(running_backend):
    app, client, address = running_backend

    assert app.state.udp_receiver is not None
    assert app.state.udp_transport is not None

    assert address[0] == "127.0.0.1"
    assert address[1] != 0


def test_udp_disabled_by_default():
    app = create_app()

    with TestClient(app):
        assert app.state.udp_receiver is None
        assert app.state.udp_transport is None


def test_udp_socket_closed_on_shutdown():
    app = create_app(
        enable_udp=True,
        udp_port=0,
    )

    with TestClient(app):
        transport = app.state.udp_transport
        receiver = app.state.udp_receiver

        assert not transport.is_closing()

    assert transport.is_closing()
    assert receiver.transport is None
    assert app.state.udp_transport is None


def test_udp_packet_accessible_via_api(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    assert send_packet(
        valid_packet, address
    ) == len(valid_packet)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).status_code == 200
    )

    response = client.get(
        "/telemetry/SAT-001"
    )

    data = response.json()

    assert data["object_id"] == "SAT-001"
    assert data["object_type"] == "satellite"
    assert data["latitude"] == 45.0
    assert data["longitude"] == -78.0
    assert data["altitude_m"] == 400000.0
    assert data["speed_mps"] == 7500.0
    assert data["heading_deg"] == 90.0


def test_udp_packet_appears_in_list(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    send_packet(valid_packet, address)

    wait_until(
        lambda: len(
            client.get("/telemetry").json()
        ) == 1
    )

    records = client.get("/telemetry").json()

    assert records[0]["object_id"] == "SAT-001"


def test_udp_updates_existing_object(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    send_packet(valid_packet, address)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).status_code == 200
    )

    updated = create_packet(
        valid_packet,
        sequence=100,
        timestamp=1767225601000,
        latitude=46.0,
    )

    send_packet(updated, address)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).json()["latitude"] == 46.0
    )

    records = client.get("/telemetry").json()

    assert len(records) == 1
    assert records[0]["latitude"] == 46.0


def test_stale_udp_packet_does_not_overwrite(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    newer = create_packet(
        valid_packet,
        sequence=100,
        timestamp=1767225601000,
        latitude=46.0,
    )

    send_packet(newer, address)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).status_code == 200
    )

    stale = create_packet(
        valid_packet,
        sequence=101,
        timestamp=1767225600000,
        latitude=20.0,
    )

    send_packet(stale, address)

    wait_until(
        lambda: app.state.udp_receiver
        .stats.handler_errors == 1
    )

    record = client.get(
        "/telemetry/SAT-001"
    ).json()

    assert record["latitude"] == 46.0


def test_conflicting_object_type_rejected(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    send_packet(valid_packet, address)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).status_code == 200
    )

    conflicting = create_packet(
        valid_packet,
        sequence=100,
        timestamp=1767225601000,
        object_type=2,
    )

    send_packet(conflicting, address)

    wait_until(
        lambda: app.state.udp_receiver
        .stats.handler_errors == 1
    )

    record = client.get(
        "/telemetry/SAT-001"
    ).json()

    assert record["object_type"] == "satellite"


def test_malformed_packet_not_stored(
    running_backend,
):
    app, client, address = running_backend

    send_packet(b"INVALID", address)

    wait_until(
        lambda: app.state.udp_receiver
        .stats.packets_rejected == 1
    )

    assert client.get("/telemetry").json() == []


def test_recovery_after_malformed_packet(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    send_packet(b"INVALID", address)

    wait_until(
        lambda: app.state.udp_receiver
        .stats.packets_rejected == 1
    )

    send_packet(valid_packet, address)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).status_code == 200
    )

    stats = app.state.udp_receiver.stats

    assert stats.packets_received == 2
    assert stats.packets_rejected == 1
    assert stats.packets_accepted == 1


def test_http_and_udp_share_same_store(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    payload = {
        "object_id": "SAT-001",
        "object_type": "satellite",
        "timestamp": "2026-01-01T00:00:00Z",
        "latitude": 10.0,
        "longitude": -78.0,
        "altitude_m": 400000.0,
        "speed_mps": 7500.0,
        "heading_deg": 90.0,
    }

    response = client.post(
        "/telemetry",
        json=payload,
    )

    assert response.status_code == 200

    updated = create_packet(
        valid_packet,
        sequence=100,
        timestamp=1767225601000,
        latitude=46.0,
    )

    send_packet(updated, address)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).json()["latitude"] == 46.0
    )

    records = client.get("/telemetry").json()

    assert len(records) == 1
    assert records[0]["latitude"] == 46.0


def test_udp_objects_support_api_filtering(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    send_packet(valid_packet, address)

    wait_until(
        lambda: client.get(
            "/telemetry/SAT-001"
        ).status_code == 200
    )

    satellites = client.get(
        "/telemetry",
        params={"object_type": "satellite"},
    ).json()

    aircraft = client.get(
        "/telemetry",
        params={"object_type": "aircraft"},
    ).json()

    assert len(satellites) == 1
    assert aircraft == []


def test_receiver_statistics_after_ingestion(
    running_backend,
    valid_packet,
):
    app, client, address = running_backend

    send_packet(valid_packet, address)

    wait_until(
        lambda: app.state.udp_receiver
        .stats.packets_accepted == 1
    )

    send_packet(b"INVALID", address)

    wait_until(
        lambda: app.state.udp_receiver
        .stats.packets_rejected == 1
    )

    stats = app.state.udp_receiver.stats

    assert stats.packets_received == 2
    assert stats.packets_accepted == 1
    assert stats.packets_rejected == 1
    assert stats.handler_errors == 0
    assert stats.socket_errors == 0

    assert stats.bytes_received == (
        len(valid_packet) + len(b"INVALID")
    )
