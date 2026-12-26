
import math
import struct

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from pydantic import ValidationError

from app.models.telemetry import ObjectType, Telemetry
from app.protocol.constants import (
    MAGIC_NUMBER,
    PROTOCOL_VERSION,
    HEADER_FORMAT,
    PAYLOAD_FORMAT,
    HEADER_SIZE,
    FIXED_PAYLOAD_SIZE,
    MAX_OBJECT_ID_LENGTH,
    MIN_PACKET_SIZE,
    MAX_PACKET_SIZE,
)


class ProtocolError(ValueError):
    """Raised when a telemetry packet is invalid."""


@dataclass(frozen=True, slots=True)
class DecodedPacket:
    sequence_number: int
    telemetry: Telemetry


WIRE_OBJECT_TYPES = {
    1: ObjectType.SATELLITE,
    2: ObjectType.AIRCRAFT,
    3: ObjectType.SHIP,
}


def decode_telemetry(packet: bytes) -> DecodedPacket:
    """Decode and validate a version 1 telemetry packet."""

    # Validate total packet size.
    if not MIN_PACKET_SIZE <= len(packet) <= MAX_PACKET_SIZE:
        raise ProtocolError("Invalid packet size")

    # Decode the packet header.
    (
        magic,
        version,
        wire_object_type,
        payload_length,
        sequence_number,
    ) = struct.unpack_from(
        HEADER_FORMAT,
        packet,
        0,
    )

    if magic != MAGIC_NUMBER:
        raise ProtocolError("Invalid magic number")

    if version != PROTOCOL_VERSION:
        raise ProtocolError("Unsupported protocol version")

    if wire_object_type not in WIRE_OBJECT_TYPES:
        raise ProtocolError("Invalid object type")

    if payload_length != len(packet) - HEADER_SIZE:
        raise ProtocolError("Payload length mismatch")

    # Decode the fixed telemetry payload.
    (
        timestamp_ms,
        latitude,
        longitude,
        altitude_m,
        speed_mps,
        heading_deg,
        object_id_length,
    ) = struct.unpack_from(
        PAYLOAD_FORMAT,
        packet,
        HEADER_SIZE,
    )

    if not 1 <= object_id_length <= MAX_OBJECT_ID_LENGTH:
        raise ProtocolError("Invalid object ID length")

    expected_payload_length = (
        FIXED_PAYLOAD_SIZE + object_id_length
    )

    if payload_length != expected_payload_length:
        raise ProtocolError("Object ID length mismatch")

    # Decode the variable-length object identifier.
    object_id_offset = HEADER_SIZE + FIXED_PAYLOAD_SIZE

    object_id_bytes = packet[
        object_id_offset:
        object_id_offset + object_id_length
    ]

    try:
        object_id = object_id_bytes.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ProtocolError(
            "Invalid UTF-8 object ID"
        ) from error

    if not object_id.strip():
        raise ProtocolError("Empty object ID")

    # Reject non-finite floating-point values.
    numeric_values = (
        latitude,
        longitude,
        altitude_m,
        speed_mps,
        heading_deg,
    )

    if not all(math.isfinite(value) for value in numeric_values):
        raise ProtocolError("Non-finite telemetry value")

    # Convert Unix milliseconds into a UTC datetime.
    try:
        timestamp = datetime(
            1970, 1, 1,
            tzinfo=timezone.utc,
        ) + timedelta(milliseconds=timestamp_ms)

    except (OverflowError, ValueError) as error:
        raise ProtocolError(
            "Invalid telemetry timestamp"
        ) from error

    # Reuse the existing backend telemetry model.
    try:
        telemetry = Telemetry(
            object_id=object_id,
            object_type=WIRE_OBJECT_TYPES[wire_object_type],
            timestamp=timestamp,
            latitude=latitude,
            longitude=longitude,
            altitude_m=altitude_m,
            speed_mps=speed_mps,
            heading_deg=heading_deg,
        )

    except ValidationError as error:
        raise ProtocolError(
            "Invalid telemetry values"
        ) from error

    return DecodedPacket(
        sequence_number=sequence_number,
        telemetry=telemetry,
    )
