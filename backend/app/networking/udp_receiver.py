
import asyncio
import logging

from collections.abc import Callable
from dataclasses import dataclass
from ipaddress import ip_address

from app.protocol import (
    DecodedPacket,
    ProtocolError,
    decode_telemetry,
)


logger = logging.getLogger(__name__)

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 5005

PacketHandler = Callable[[DecodedPacket], None]


@dataclass(slots=True)
class ReceiverStats:
    packets_received: int = 0
    packets_accepted: int = 0
    packets_rejected: int = 0
    handler_errors: int = 0
    socket_errors: int = 0
    bytes_received: int = 0


class UdpReceiver(asyncio.DatagramProtocol):

    def __init__(
        self,
        packet_handler: PacketHandler,
    ) -> None:
        self.packet_handler = packet_handler
        self.stats = ReceiverStats()

        self.transport: (
            asyncio.DatagramTransport | None
        ) = None

    def connection_made(
        self,
        transport: asyncio.BaseTransport,
    ) -> None:
        self.transport = transport

        logger.info(
            "UDP receiver listening on %s",
            transport.get_extra_info("sockname"),
        )

    def datagram_received(
        self,
        data: bytes,
        addr: tuple,
    ) -> None:
        self.stats.packets_received += 1
        self.stats.bytes_received += len(data)

        # Enforce the local-only security boundary.
        if not ip_address(addr[0]).is_loopback:
            self.stats.packets_rejected += 1

            logger.debug(
                "Rejected non-loopback sender: %s",
                addr,
            )

            return

        # Decode and validate the binary packet.
        try:
            decoded_packet = decode_telemetry(data)

        except ProtocolError as error:
            self.stats.packets_rejected += 1

            logger.debug(
                "Rejected telemetry from %s: %s",
                addr,
                error,
            )

            return

        # Forward validated telemetry.
        try:
            self.packet_handler(decoded_packet)

        except Exception:
            self.stats.handler_errors += 1

            logger.exception(
                "Telemetry packet handler failed"
            )

            return

        self.stats.packets_accepted += 1

    def error_received(
        self,
        exc: Exception,
    ) -> None:
        self.stats.socket_errors += 1

        logger.warning(
            "UDP socket error: %s",
            exc,
        )

    def connection_lost(
        self,
        exc: Exception | None,
    ) -> None:
        self.transport = None

        if exc is not None:
            self.stats.socket_errors += 1

            logger.warning(
                "UDP receiver connection lost: %s",
                exc,
            )

        else:
            logger.info("UDP receiver closed")


async def start_udp_receiver(
    packet_handler: PacketHandler,
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
) -> tuple[
    asyncio.DatagramTransport,
    UdpReceiver,
]:
    address = ip_address(host)

    if not address.is_loopback:
        raise ValueError(
            "Only loopback addresses are supported"
        )

    if not 0 <= port <= 65535:
        raise ValueError("Invalid UDP port")

    loop = asyncio.get_running_loop()

    transport, receiver = (
        await loop.create_datagram_endpoint(
            lambda: UdpReceiver(packet_handler),
            local_addr=(host, port),
        )
    )

    return transport, receiver
