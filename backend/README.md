# Backend foundation (M0.3)

Python 3.12+ recommended; use a stable Python release. From backend, create and activate a virtual environment, then run:

```sh
python -m pip install -r requirements-dev.txt
python -m pytest
python -m uvicorn app.main:app --reload
```

Swagger UI: http://127.0.0.1:8000/docs

| Method | Path | Purpose |
|---|---|---|
| GET | /health | Service status |
| POST | /telemetry | Validate and store latest observation |
| GET | /telemetry | List observations; optional object_type, limit, offset |
| GET | /telemetry/{object_id} | Retrieve one object |
| WebSocket | /telemetry/stream | Read-only latest-state snapshots |

Example POST body:

```json
{"object_id":"SAT-001","object_type":"satellite","timestamp":"2026-10-29T12:00:00Z","latitude":43.9,"longitude":-78.8,"altitude_m":550000,"speed_mps":7600,"heading_deg":90}
```

Timestamps require timezone offsets. Coordinates are degrees; altitude is metres and speed metres per second. IDs are globally unique. Older observations and conflicting object types return 409. Invalid data returns 422. Storage is process-local, limited to 10,000 objects, and lost on restart. This unauthenticated development API is intended for loopback use only; CORS is restricted to local Vite origins and is not authentication. Do not expose publicly. WebSocket browser origins are restricted to the same local Vite development
and preview origins. Each connected client receives the complete latest state
once per second; client messages are rejected. See the
[Telemetry Integration Guide](../docs/telemetry-integration.md) for the frame
format, reconnect behavior and running the full local prototype. Persistent
storage and authenticated production deployment are future milestones.
