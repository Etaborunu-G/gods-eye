
import json
import math
import os
import subprocess
import time

from collections import Counter
from datetime import datetime
from pathlib import Path

import pytest

from fastapi.testclient import TestClient

from app.main import create_app


PROJECT_ROOT = Path(__file__).resolve().parents[2]

SPACECRAFT_DIR = PROJECT_ROOT / "spacecraft"

EXECUTABLE_NAME = (
    "gods_eye_simulator.exe"
    if os.name == "nt"
    else "gods_eye_simulator"
)

SIMULATOR_PATH = Path(
    os.environ.get(
        "GODS_EYE_SIMULATOR_PATH",
        str(
            SPACECRAFT_DIR
            / "build"
            / EXECUTABLE_NAME
        ),
    )
).resolve()

EXPECTED_COUNTS = {
    "satellite": 10,
    "aircraft": 20,
    "ship": 15,
}

EXPECTED_TOTAL = sum(EXPECTED_COUNTS.values())


def wait_until(
    predicate,
    process,
    timeout=10.0,
):
    deadline = time.monotonic() + timeout

    while time.monotonic() < deadline:

        if process.poll() is not None:
            raise AssertionError(
                "Simulator exited unexpectedly "
                f"with code {process.returncode}"
            )

        if predicate():
            return

        time.sleep(0.05)

    raise AssertionError(
        "Timed out waiting for simulator telemetry"
    )


@pytest.fixture
def live_system(tmp_path):

    if not SIMULATOR_PATH.is_file():
        pytest.skip(
            "C++ simulator executable not found. "
            "Build the simulator before running "
            "end-to-end tests."
        )

    config_path = tmp_path / "simulation.json"

    config = {
        "satellite_count": 10,
        "aircraft_count": 20,
        "ship_count": 15,
        "update_interval_ms": 1000,
        "random_seed": 42,
    }

    config_path.write_text(
        json.dumps(config),
        encoding="utf-8",
    )

    app = create_app(
        enable_udp=True,
        udp_port=5005,
    )

    log_path = tmp_path / "simulator.log"

    with TestClient(app) as client:

        with log_path.open("w+") as log_file:

            process = subprocess.Popen(
                [
                    str(SIMULATOR_PATH),
                    str(config_path),
                ],
                cwd=str(SPACECRAFT_DIR),
                stdout=log_file,
                stderr=subprocess.STDOUT,
            )

            try:

                def all_objects_received():
                    response = client.get(
                        "/telemetry"
                    )

                    return (
                        response.status_code == 200
                        and len(response.json())
                        == EXPECTED_TOTAL
                    )

                wait_until(
                    all_objects_received,
                    process,
                )

                yield app, client, process

            finally:

                if process.poll() is None:
                    process.terminate()

                    try:
                        process.wait(timeout=5)

                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait(timeout=5)

                log_file.flush()
                log_file.seek(0)

                print(
                    "\nSimulator output:\n"
                    + log_file.read()
                )


def test_all_simulated_objects_received(
    live_system,
):
    app, client, process = live_system

    response = client.get("/telemetry")

    assert response.status_code == 200

    records = response.json()

    assert len(records) == EXPECTED_TOTAL

    # The browser receives the same 45 records from the actual C++ process.
    with client.websocket_connect("/telemetry/stream") as ws:
        first = ws.receive_json()
        assert first["type"] == "snapshot"
        assert len(first["records"]) == EXPECTED_TOTAL
        before = {record["object_id"]: record for record in first["records"]}
        for _ in range(10):
            after = ws.receive_json()["records"]
            assert len(after) == EXPECTED_TOTAL
            if any(
                record["timestamp"] > before[record["object_id"]]["timestamp"]
                and (
                    record["latitude"] != before[record["object_id"]]["latitude"]
                    or record["longitude"] != before[record["object_id"]]["longitude"]
                )
                for record in after
            ):
                break
        else:
            pytest.fail("Simulator updates did not reach the WebSocket stream")


def test_correct_object_type_distribution(
    live_system,
):
    app, client, process = live_system

    records = client.get("/telemetry").json()

    counts = Counter(
        record["object_type"]
        for record in records
    )

    assert dict(counts) == EXPECTED_COUNTS


def test_all_object_ids_are_unique(
    live_system,
):
    app, client, process = live_system

    records = client.get("/telemetry").json()

    object_ids = {
        record["object_id"]
        for record in records
    }

    assert len(object_ids) == EXPECTED_TOTAL


def test_all_telemetry_values_are_valid(
    live_system,
):
    app, client, process = live_system

    records = client.get("/telemetry").json()

    numeric_fields = (
        "latitude",
        "longitude",
        "altitude_m",
        "speed_mps",
        "heading_deg",
    )

    for record in records:

        for field in numeric_fields:
            assert math.isfinite(record[field])

        assert -90 <= record["latitude"] <= 90

        assert -180 <= record["longitude"] <= 180

        assert record["speed_mps"] >= 0

        assert 0 <= record["heading_deg"] < 360

        assert record["object_id"]

        timestamp = datetime.fromisoformat(
            record["timestamp"].replace(
                "Z", "+00:00"
            )
        )

        assert timestamp.tzinfo is not None


@pytest.mark.parametrize(
    "object_type, expected_count",
    [
        ("satellite", 10),
        ("aircraft", 20),
        ("ship", 15),
    ],
)
def test_api_filtering(
    live_system,
    object_type,
    expected_count,
):
    app, client, process = live_system

    response = client.get(
        "/telemetry",
        params={"object_type": object_type},
    )

    assert response.status_code == 200

    records = response.json()

    assert len(records) == expected_count

    assert all(
        record["object_type"] == object_type
        for record in records
    )


@pytest.mark.parametrize(
    "object_id",
    [
        "SAT-001",
        "AIR-001",
        "SHP-001",
    ],
)
def test_objects_continuously_update(
    live_system,
    object_id,
):
    app, client, process = live_system

    response = client.get(
        f"/telemetry/{object_id}"
    )

    assert response.status_code == 200

    before = response.json()

    before_timestamp = datetime.fromisoformat(
        before["timestamp"].replace(
            "Z", "+00:00"
        )
    )

    def object_has_updated():

        after = client.get(
            f"/telemetry/{object_id}"
        ).json()

        after_timestamp = datetime.fromisoformat(
            after["timestamp"].replace(
                "Z", "+00:00"
            )
        )

        position_changed = (
            after["latitude"] != before["latitude"]
            or after["longitude"]
            != before["longitude"]
        )

        timestamp_advanced = (
            after_timestamp > before_timestamp
        )

        return (
            position_changed
            and timestamp_advanced
        )

    wait_until(
        object_has_updated,
        process,
        timeout=10.0,
    )


def test_receiver_accepts_simulator_packets(
    live_system,
):
    app, client, process = live_system

    stats = app.state.udp_receiver.stats

    assert stats.packets_received >= EXPECTED_TOTAL

    assert stats.packets_accepted >= EXPECTED_TOTAL

    assert stats.packets_rejected == 0

    assert stats.handler_errors == 0

    assert stats.socket_errors == 0


def test_simulator_remains_running(
    live_system,
):
    app, client, process = live_system

    assert process.poll() is None

    response = client.get("/health")

    assert response.status_code == 200
