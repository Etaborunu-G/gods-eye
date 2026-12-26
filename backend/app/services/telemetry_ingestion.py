
from collections.abc import Callable

from app.protocol import DecodedPacket
from app.models.telemetry import Telemetry


def create_packet_handler(
    store_telemetry: Callable[[Telemetry], object],
) -> Callable[[DecodedPacket], None]:

    def handle_packet(packet: DecodedPacket) -> None:
        store_telemetry(packet.telemetry)

    return handle_packet
