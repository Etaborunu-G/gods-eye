
# God's Eye — Telemetry Integration

## Overview

God's Eye implements a cross-language telemetry
pipeline connecting a C++ simulation engine to
a Python FastAPI backend using a versioned
binary protocol over UDP, then renders the latest simulated positions
in the React/Cesium frontend.

## Architecture

C++ Simulator
    |
Binary Serializer
    |
UDP Transmitter
    |
127.0.0.1:5005
    |
Python UDP Receiver
    |
Binary Decoder
    |
Telemetry Store
    |
FastAPI REST API + read-only WebSocket
    |
React + TypeScript telemetry client
    |
Cesium tracking entities

## Technology Stack

- C++20
- Boost.Asio
- CMake
- Ninja
- nlohmann/json
- Python
- asyncio
- FastAPI
- Pydantic
- Pytest
- GitHub Actions
- React, TypeScript, CesiumJS and Vitest

## Default Simulation Configuration

| Parameter | Value |
|---|---:|
| Satellites | 10 |
| Aircraft | 20 |
| Ships | 15 |
| Total objects | 45 |
| Update interval | 1000 ms |
| Random seed | 42 |
| UDP host | 127.0.0.1 |
| UDP port | 5005 |
| Protocol version | 1 |

## Communication Protocol

The simulator transmits one binary UDP datagram
per tracked object per simulation cycle.

Protocol characteristics:

- Big-endian byte ordering.
- Versioned packet header.
- IEEE 754 binary64 floating-point values.
- UTC Unix timestamps in milliseconds.
- Sequential packet identifiers.
- Explicit object type identifiers.
- Variable-length object identifiers.
- Packet sizes between 66 and 193 bytes.

The current simulator generates timestamps
with second-level precision.

See:

../protocol/specification/telemetry-v1.md

## Data Consistency

The telemetry store maintains the latest
accepted state of each tracked object.

Incoming telemetry is rejected when:

- The packet is malformed.
- The protocol version is unsupported.
- The telemetry values are invalid.
- The timestamp is older than the stored state.
- The object type conflicts with an existing ID.
- A new object would exceed storage capacity.

Sequence numbers are diagnostic.
Timestamps determine telemetry freshness.

Equal timestamps are currently accepted.

HTTP and UDP ingestion share the same
TelemetryStore.upsert() implementation.

## Running Locally

### Terminal 1: Python Backend

From the repository root:

    cd backend
    .\.venv\Scripts\Activate.ps1
    python -m uvicorn app.main:app --reload

The backend exposes:

- REST API: http://127.0.0.1:8000
- API documentation: http://127.0.0.1:8000/docs
- UDP receiver: 127.0.0.1:5005

### Terminal 2: C++ Simulator

From the repository root:

    cd spacecraft
    cmake --build build --parallel
    .\build\gods_eye_simulator.exe

The simulator begins transmitting telemetry
immediately after initialization.

### Terminal 3: Verify Telemetry

    Invoke-RestMethod http://127.0.0.1:8000/telemetry

The default configuration produces 45 objects.

### Terminal 4: Frontend

From the repository root:

    cd frontend
    npm ci
    npm run dev

Open http://localhost:5173. The root `.env` may set
`VITE_TELEMETRY_API_URL=http://127.0.0.1:8000` (the default).
No Cesium token is required to test the local imagery fallback.

1. Explore: Earth only, no tracking objects.
2. Space: 10 simulated satellites (blue markers).
3. Flights: 20 simulated aircraft (amber markers).
4. Marine: 15 simulated ships (green markers).

The Control Center and mobile telemetry panel display active-mode counts.
Counts are all fresh known objects in the mode, not just the visible hemisphere.
The globe and terrain naturally obscure markers behind the horizon or terrain.
Synthetic ships may be on land; the generator is a test utility, not a
navigation or orbital model.

Stop the generator: objects expire from the display after 15 seconds.
Stop the backend: the connection indicator changes to reconnecting.
Restart both: the stream reconnects and the objects return automatically.
The development/preview server is local-only; do not expose the unauthenticated
REST ingestion or WebSocket service on the internet.

## REST API

| Method | Endpoint | Description |
|---|---|---|
| GET | /health | Backend health |
| GET | /telemetry | List tracked objects |
| GET | /telemetry/{object_id} | Retrieve an object |
| POST | /telemetry | HTTP telemetry ingestion |

Supported list filters:

- object_type
- limit
- offset

## WebSocket API

Connect to `ws://127.0.0.1:8000/telemetry/stream`. After acceptance and at
one-second intervals the server sends an authoritative JSON snapshot:

```json
{"type":"snapshot","records":[{"object_id":"SAT-001","object_type":"satellite","timestamp":"2026-12-29T12:00:00Z","latitude":43.9,"longitude":-78.8,"altitude_m":550000,"speed_mps":7600,"heading_deg":90}]}
```

The record schema matches REST. Empty snapshots are valid heartbeats.
The stream is read-only: client messages are rejected. Browser origins must
match the local Vite dev or preview origin. The snapshot is capped by the
store's 10,000-record limit and coalesces updates rather than queuing every UDP
datagram; it is not a historical event log.

On mount, the frontend requests a paginated REST snapshot and starts the
WebSocket. The first valid stream snapshot takes precedence, and subsequent
snapshots replace the latest state. Invalid messages are ignored. The status
indicator reflects valid stream traffic, not whether a simulator is running.
A five-second valid-heartbeat timeout triggers reconnect; retry delays
increase from one second up to fifteen seconds. Records more than fifteen
seconds old or more than five seconds ahead of the browser clock are hidden.
This assumes reasonably synchronized local clocks. Unmount aborts REST,
closes the socket, cancels timers and removes owned tracking entities.

## Automated Testing

### C++ Tests

From spacecraft:

    ctest --test-dir build --output-on-failure

Test suites:

- TelemetryTests
- SimulatorTests
- ProtocolTests
- UdpTransmitterTests

### Python Tests

From backend:

    python -m pytest -v

Expected backend test distribution at M0.6:

| Category | Tests |
|---|---:|
| REST API | 13 |
| Binary protocol | 29 |
| UDP receiver | 17 |
| Backend integration | 13 |
| Cross-language end-to-end | 12 |
| WebSocket stream | 5 |
| Total | 89 |

### Cross-Language Tests

Build the C++ simulator before running:

    python -m pytest tests/test_end_to_end.py -v

The tests launch the actual simulator executable
and verify telemetry ingestion and moving WebSocket snapshots through FastAPI.

Stop manually running simulator and backend
instances before executing these tests.

The simulator currently uses a fixed UDP port.

The executable location can be overridden using
the GODS_EYE_SIMULATOR_PATH environment variable.

Missing executables cause local end-to-end
tests to be skipped. Integration CI verifies
that all 12 end-to-end tests execute.

## Continuous Integration

GitHub Actions provides independent workflows
for backend, spacecraft and integration testing.

The integration workflow:

1. Installs C++ dependencies.
2. Builds the simulator.
3. Runs C++ tests.
4. Verifies the simulator executable.
5. Installs Python dependencies.
6. Executes backend and end-to-end tests.
7. Verifies that end-to-end tests were not skipped.
8. Uploads JUnit XML test results.

## Current Limitations

- UDP does not guarantee packet delivery.
- UDP does not guarantee packet ordering.
- Communication is restricted to loopback.
- No application-level encryption or authentication.
- No delivery acknowledgements.
- No persistent telemetry storage.
- Maximum storage capacity of 10,000 objects.
- Fixed UDP destination port.
- No parallel cross-language testing.
- No measured maximum throughput.
- No realistic orbital or navigation physics.
- No real-world feeds, orbital paths, object inspection or persistence yet.
- Storage exceptions remain coupled to HTTP.
- Simulator serialization currently supports
  printable ASCII object identifiers.

## Future Improvements

- Configurable UDP destination.
- Graceful simulator shutdown.
- Persistent telemetry storage.
- Domain-specific storage exceptions.
- Performance and packet-loss benchmarking.
- Delta streaming / asynchronous networking when required by M4–M5.
- Real-world telemetry sources.
- Satellite detail, orbit and object selection in later milestones.
