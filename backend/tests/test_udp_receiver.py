
import asyncio
import json
import socket
import struct

from pathlib import Path

import pytest

from app.networking import (
    DEFAULT_HOST,
    DEFAULT_PORT,
    ReceiverStats,
    UdpReceiver,
    start_udp_receiver,
)


VECTOR_PATH = (
    Path(__file__).resolve().parents[2]
    / "protocol"
    / "test_vectors"
    / "telemetry_v1.json"
)


@pytest.fixture
def valid_packet():
    with VECTOR_PATH.open(
        "r", encoding="utf-8"
    ) as file:
        data = json.load(file)

    return bytes.fromhex(
        data["vectors"][0]["expected_hex"]
    )


async def wait_until(predicate, timeout=2.0):
    async def poll():
        while not predicate():
            await asyncio.sleep(0.005)

    await asyncio.wait_for(
        poll(),
        timeout=timeout,
    )


def test_default_configuration():
    assert DEFAULT_HOST == "127.0.0.1"
    assert DEFAULT_PORT == 5005


def test_initial_receiver_statistics():
    receiver = UdpReceiver(lambda packet: None)

    assert receiver.stats == ReceiverStats()
    assert receiver.transport is None


def test_receive_valid_datagram(valid_packet):
    async def scenario():
        received = []

        transport, receiver = await start_udp_receiver(
            received.append,
            port=0,
        )

        try:
            address = transport.get_extra_info(
                "sockname"
            )

            with socket.socket(
                socket.AF_INET,
                socket.SOCK_DGRAM,
            ) as sender:
                sender.sendto(
                    valid_packet,
                    address,
                )

            await wait_until(
                lambda: len(received) == 1
            )

            assert received[0].telemetry.object_id == (
                "SAT-001"
            )

            assert received[0].sequence_number == (
                72623859790382856
            )

            assert receiver.stats.packets_received == 1
            assert receiver.stats.packets_accepted == 1
            assert receiver.stats.packets_rejected == 0
            assert receiver.stats.handler_errors == 0
            assert receiver.stats.bytes_received == 72

        finally:
            transport.close()

            await wait_until(
                lambda: receiver.transport is None
            )

    asyncio.run(scenario())


def test_receive_multiple_datagrams(valid_packet):
    async def scenario():
        received = []

        transport, receiver = await start_udp_receiver(
            received.append,
            port=0,
        )

        try:
            address = transport.get_extra_info(
                "sockname"
            )

            with socket.socket(
                socket.AF_INET,
                socket.SOCK_DGRAM,
            ) as sender:

                for sequence in range(5):
                    packet = bytearray(valid_packet)

                    packet[8:16] = struct.pack(
                        ">Q",
                        sequence,
                    )

                    sender.sendto(
                        bytes(packet),
                        address,
                    )

            await wait_until(
                lambda: len(received) == 5
            )

            sequences = sorted(
                packet.sequence_number
                for packet in received
            )

            assert sequences == list(range(5))

            assert receiver.stats.packets_received == 5
            assert receiver.stats.packets_accepted == 5
            assert receiver.stats.packets_rejected == 0
            assert receiver.stats.bytes_received == 360

        finally:
            transport.close()

            await wait_until(
                lambda: receiver.transport is None
            )

    asyncio.run(scenario())


def test_reject_malformed_datagram(valid_packet):
    async def scenario():
        received = []

        transport, receiver = await start_udp_receiver(
            received.append,
            port=0,
        )

        try:
            address = transport.get_extra_info(
                "sockname"
            )

            malformed = b"FAIL" + valid_packet[4:]

            with socket.socket(
                socket.AF_INET,
                socket.SOCK_DGRAM,
            ) as sender:
                sender.sendto(
                    malformed,
                    address,
                )

            await wait_until(
                lambda: receiver.stats.packets_received == 1
            )

            assert received == []
            assert receiver.stats.packets_accepted == 0
            assert receiver.stats.packets_rejected == 1
            assert receiver.stats.bytes_received == 72

        finally:
            transport.close()

            await wait_until(
                lambda: receiver.transport is None
            )

    asyncio.run(scenario())


def test_recovery_after_malformed_packet(valid_packet):
    async def scenario():
        received = []

        transport, receiver = await start_udp_receiver(
            received.append,
            port=0,
        )

        try:
            address = transport.get_extra_info(
                "sockname"
            )

            with socket.socket(
                socket.AF_INET,
                socket.SOCK_DGRAM,
            ) as sender:

                sender.sendto(b"invalid", address)

                await wait_until(
                    lambda: receiver.stats.packets_rejected == 1
                )

                sender.sendto(valid_packet, address)

                await wait_until(
                    lambda: len(received) == 1
                )

            assert receiver.stats.packets_received == 2
            assert receiver.stats.packets_accepted == 1
            assert receiver.stats.packets_rejected == 1

            assert receiver.stats.bytes_received == (
                len(b"invalid") + len(valid_packet)
            )

        finally:
            transport.close()

            await wait_until(
                lambda: receiver.transport is None
            )

    asyncio.run(scenario())


def test_handler_failure(valid_packet):
    def failing_handler(packet):
        raise RuntimeError("Simulated handler failure")

    receiver = UdpReceiver(failing_handler)

    receiver.datagram_received(
        valid_packet,
        ("127.0.0.1", 12345),
    )

    assert receiver.stats.packets_received == 1
    assert receiver.stats.packets_accepted == 0
    assert receiver.stats.packets_rejected == 0
    assert receiver.stats.handler_errors == 1


def test_recovery_after_handler_failure(valid_packet):
    received = []
    attempts = 0

    def handler(packet):
        nonlocal attempts

        attempts += 1

        if attempts == 1:
            raise RuntimeError("First callback failed")

        received.append(packet)

    receiver = UdpReceiver(handler)

    receiver.datagram_received(
        valid_packet,
        ("127.0.0.1", 12345),
    )

    receiver.datagram_received(
        valid_packet,
        ("127.0.0.1", 12345),
    )

    assert len(received) == 1

    assert receiver.stats.packets_received == 2
    assert receiver.stats.packets_accepted == 1
    assert receiver.stats.handler_errors == 1


def test_reject_non_loopback_sender(valid_packet):
    received = []

    receiver = UdpReceiver(received.append)

    receiver.datagram_received(
        valid_packet,
        ("192.0.2.1", 12345),
    )

    assert received == []
    assert receiver.stats.packets_received == 1
    assert receiver.stats.packets_rejected == 1
    assert receiver.stats.packets_accepted == 0


@pytest.mark.parametrize(
    "host",
    [
        "0.0.0.0",
        "192.0.2.1",
        "::",
    ],
)
def test_reject_non_loopback_binding(host):
    async def scenario():
        with pytest.raises(
            ValueError,
            match="Only loopback",
        ):
            await start_udp_receiver(
                lambda packet: None,
                host=host,
                port=0,
            )

    asyncio.run(scenario())


@pytest.mark.parametrize(
    "port",
    [-1, 65536],
)
def test_reject_invalid_port(port):
    async def scenario():
        with pytest.raises(
            ValueError,
            match="Invalid UDP port",
        ):
            await start_udp_receiver(
                lambda packet: None,
                port=port,
            )

    asyncio.run(scenario())


def test_socket_error():
    receiver = UdpReceiver(lambda packet: None)

    receiver.error_received(
        OSError("Simulated socket error")
    )

    assert receiver.stats.socket_errors == 1


def test_connection_lost_with_error():
    receiver = UdpReceiver(lambda packet: None)

    receiver.connection_lost(
        OSError("Simulated connection failure")
    )

    assert receiver.transport is None
    assert receiver.stats.socket_errors == 1


def test_receiver_shutdown():
    async def scenario():
        transport, receiver = await start_udp_receiver(
            lambda packet: None,
            port=0,
        )

        try:
            assert receiver.transport is transport
            assert not transport.is_closing()

        finally:
            transport.close()

            await wait_until(
                lambda: receiver.transport is None
            )

        assert transport.is_closing()
        assert receiver.stats.socket_errors == 0

    asyncio.run(scenario())
