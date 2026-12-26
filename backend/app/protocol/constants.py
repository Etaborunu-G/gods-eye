
import struct
from typing import Final

MAGIC_NUMBER: Final[int] = 0x474F4453
PROTOCOL_VERSION: Final[int] = 1

HEADER_FORMAT: Final[str] = ">IBBHQ"
PAYLOAD_FORMAT: Final[str] = ">QdddddB"

HEADER_SIZE: Final[int] = struct.calcsize(HEADER_FORMAT)
FIXED_PAYLOAD_SIZE: Final[int] = struct.calcsize(PAYLOAD_FORMAT)

MAX_OBJECT_ID_LENGTH: Final[int] = 128

MIN_PACKET_SIZE: Final[int] = (
    HEADER_SIZE + FIXED_PAYLOAD_SIZE + 1
)

MAX_PACKET_SIZE: Final[int] = (
    HEADER_SIZE
    + FIXED_PAYLOAD_SIZE
    + MAX_OBJECT_ID_LENGTH
)
