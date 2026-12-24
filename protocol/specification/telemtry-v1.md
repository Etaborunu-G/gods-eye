
# God's Eye Telemetry Protocol

## Version

1.0

## Purpose

Defines a cross-platform binary communication protocol
for transmitting simulated telemetry from the C++
simulator to the Python backend.

## Transport

- Protocol: UDP
- Default address: 127.0.0.1
- Default port: 5005
- Byte order: Big-endian
- One telemetry packet per UDP datagram

## Packet Header

Fixed header size: 16 bytes.

| Field | Type | Size | Offset |
|---|---|---|---|
| Magic | uint32 | 4 | 0 |
| Version | uint8 | 1 | 4 |
| Object type | uint8 | 1 | 5 |
| Payload length | uint16 | 2 | 6 |
| Sequence number | uint64 | 8 | 8 |

### Magic Number

0x474F4453 (ASCII: GODS)

### Protocol Version

1

### Object Types

| Value | Type |
|---|---|
| 1 | Satellite |
| 2 | Aircraft |
| 3 | Ship |

All other values are invalid in version 1.

## Telemetry Payload

Offsets are relative to the beginning of the payload.

| Field | Type | Size | Offset |
|---|---|---|---|
| Timestamp | uint64 | 8 | 0 |
| Latitude | float64 | 8 | 8 |
| Longitude | float64 | 8 | 16 |
| Altitude | float64 | 8 | 24 |
| Speed | float64 | 8 | 32 |
| Heading | float64 | 8 | 40 |
| Object ID length | uint8 | 1 | 48 |
| Object ID | UTF-8 | Variable | 49 |

Floating-point values use IEEE 754 binary64 encoding.

## Field Constraints

- Timestamp: Unix epoch milliseconds, UTC.
- Latitude: -90 to 90 degrees.
- Longitude: -180 to 180 degrees.
- Altitude: finite value in metres.
- Speed: finite, non-negative metres per second.
- Heading: finite, 0 inclusive to 360 exclusive.
- Object ID: 1 to 128 UTF-8 bytes.
- Object ID must not be empty or whitespace-only.
- All floating-point values must be finite.

## Packet Size

Header size: 16 bytes.

Payload size: 49 + object ID byte length.

Minimum packet size: 66 bytes.

Maximum packet size: 193 bytes.

## Sequence Numbers

Sequence numbers start at zero and increment for
each transmitted packet within a simulator session.

Sequence numbers may reset when the simulator restarts.

Receivers must tolerate packet loss, duplication
and out-of-order delivery.

Sequence numbers are diagnostic in version 1.
Per-object timestamps determine telemetry freshness.

## Validation

Receivers must reject packets containing:

- Incorrect magic numbers.
- Unsupported protocol versions.
- Invalid object types.
- Incorrect payload lengths.
- Truncated or trailing data.
- Invalid UTF-8 object identifiers.
- Invalid object identifier lengths.
- Invalid telemetry values.
- Timestamps unsupported by the backend.

## Security

Version 1 is intended for local development.

The protocol does not provide encryption,
authentication or application-level integrity checks.

The receiver must bind to the loopback interface
by default.

## Future Extensions

- Session identifiers.
- Packet integrity checks.
- Authentication.
- Encryption.
- Batch telemetry transmission.
- Additional message types.
