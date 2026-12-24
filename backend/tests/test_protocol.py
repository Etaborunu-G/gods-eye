
import json
import struct

from datetime import datetime
from pathlib import Path

import pytest

from app.protocol import (
    ProtocolError,
    decode_telemetry,
)

from app.protocol.constants import (
    HEADER_SIZE,
    FIXED_PAYLOAD_SIZE,
    MIN_PACKET_SIZE,
    MAX_PACKET_SIZE,
)


VECTOR_PATH = (
    Path(__file__).resolve().parents[2]
    / "protocol"
    / "test_vectors"
    / "telemetry_v1.json"
)


@pytest.fixture
def reference_vector():
    with VECTOR_PATH.open(
        "r", encoding="utf-8"
    ) as file:
        data = json.load(file)

    return data["vectors"][0]


@pytest.fixture
def valid_packet(reference_vector):
    return bytes.fromhex(
        reference_vector["expected_hex"]
    )


def replace_bytes(packet, offset, replacement):
    modified = bytearray(packet)

    modified[
        offset:offset + len(replacement)
    ] = replacement

    return bytes(modified)


def test_protocol_constants():
    assert HEADER_SIZE == 16
    assert FIXED_PAYLOAD_SIZE == 49
    assert MIN_PACKET_SIZE == 66
    assert MAX_PACKET_SIZE == 193


def test_reference_packet_size(
    reference_vector, valid_packet
):
    assert len(valid_packet) == (
        reference_vector["expected_packet_size"]
    )


def test_decode_reference_packet(
    reference_vector, valid_packet
):
    decoded = decode_telemetry(valid_packet)
    expected = reference_vector["telemetry"]

    assert decoded.sequence_number == (
        reference_vector["sequence_number"]
    )

    telemetry = decoded.telemetry

    assert telemetry.object_id == expected["object_id"]

    assert telemetry.object_type.value == (
        expected["object_type"]
    )

    assert telemetry.timestamp == datetime.fromisoformat(
        expected["timestamp"]
    )

    assert telemetry.latitude == expected["latitude"]
    assert telemetry.longitude == expected["longitude"]
    assert telemetry.altitude_m == expected["altitude_m"]
    assert telemetry.speed_mps == expected["speed_mps"]
    assert telemetry.heading_deg == expected["heading_deg"]


@pytest.mark.parametrize(
    "wire_type, expected_type",
    [
        (1, "satellite"),
        (2, "aircraft"),
        (3, "ship"),
    ],
)
def test_object_types(
    valid_packet, wire_type, expected_type
):
    packet = replace_bytes(
        valid_packet, 5, bytes([wire_type])
    )

    decoded = decode_telemetry(packet)

    assert decoded.telemetry.object_type.value == (
        expected_type
    )


def test_reject_empty_packet():
    with pytest.raises(ProtocolError):
        decode_telemetry(b"")


def test_reject_truncated_packet(valid_packet):
    with pytest.raises(ProtocolError):
        decode_telemetry(valid_packet[:-1])


def test_reject_trailing_bytes(valid_packet):
    with pytest.raises(ProtocolError):
        decode_telemetry(valid_packet + b"\x00")


def test_reject_invalid_magic(valid_packet):
    packet = replace_bytes(
        valid_packet, 0, b"FAIL"
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


def test_reject_invalid_version(valid_packet):
    packet = replace_bytes(
        valid_packet, 4, b"\x02"
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


def test_reject_invalid_object_type(valid_packet):
    packet = replace_bytes(
        valid_packet, 5, b"\xFF"
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


def test_reject_invalid_payload_length(valid_packet):
    packet = replace_bytes(
        valid_packet, 6, b"\x00\x01"
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


def test_reject_invalid_id_length(valid_packet):
    packet = replace_bytes(
        valid_packet, 64, b"\x00"
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


def test_reject_invalid_utf8(valid_packet):
    packet = replace_bytes(
        valid_packet, 65, b"\xFF"
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


def test_reject_whitespace_id(valid_packet):
    packet = replace_bytes(
        valid_packet, 65, b"       "
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


@pytest.mark.parametrize(
    "offset, value",
    [
        (24, 91.0),
        (32, -181.0),
        (48, -1.0),
        (56, 360.0),
        (24, float("nan")),
        (40, float("inf")),
        (48, float("-inf")),
    ],
)
def test_reject_invalid_numeric_values(
    valid_packet, offset, value
):
    packet = replace_bytes(
        valid_packet,
        offset,
        struct.pack(">d", value),
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


def test_reject_invalid_timestamp(valid_packet):
    packet = replace_bytes(
        valid_packet,
        16,
        struct.pack(">Q", 2**64 - 1),
    )

    with pytest.raises(ProtocolError):
        decode_telemetry(packet)


@pytest.mark.parametrize(
    "sequence_number",
    [0, 1, 2**64 - 1],
)
def test_sequence_number_boundaries(
    valid_packet, sequence_number
):
    packet = replace_bytes(
        valid_packet,
        8,
        struct.pack(">Q", sequence_number),
    )

    decoded = decode_telemetry(packet)

    assert decoded.sequence_number == sequence_number


@pytest.mark.parametrize("id_length", [1, 128])
def test_packet_size_boundaries(
    valid_packet, id_length
):
    object_id = b"A" * id_length

    packet = bytearray(valid_packet[:65])

    packet[6:8] = struct.pack(
        ">H", FIXED_PAYLOAD_SIZE + id_length
    )

    packet[64] = id_length
    packet.extend(object_id)

    decoded = decode_telemetry(bytes(packet))

    assert len(packet) == 65 + id_length
    assert decoded.telemetry.object_id == (
        "A" * id_length
    )
