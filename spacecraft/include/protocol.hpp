
#pragma once

#include "telemetry.hpp"

#include <cstddef>
#include <cstdint>
#include <vector>

namespace gods_eye::protocol {

inline constexpr std::uint32_t MAGIC_NUMBER = 0x474F4453;
inline constexpr std::uint8_t PROTOCOL_VERSION = 1;

inline constexpr std::size_t HEADER_SIZE = 16;
inline constexpr std::size_t FIXED_PAYLOAD_SIZE = 49;
inline constexpr std::size_t MAX_OBJECT_ID_LENGTH = 128;

inline constexpr std::size_t MIN_PACKET_SIZE =
    HEADER_SIZE + FIXED_PAYLOAD_SIZE + 1;

inline constexpr std::size_t MAX_PACKET_SIZE =
    HEADER_SIZE + FIXED_PAYLOAD_SIZE + MAX_OBJECT_ID_LENGTH;

enum class WireObjectType : std::uint8_t {
    Satellite = 1,
    Aircraft = 2,
    Ship = 3
};

using ByteBuffer = std::vector<std::uint8_t>;

[[nodiscard]] ByteBuffer serializeTelemetry(
    const Telemetry& telemetry,
    std::uint64_t sequenceNumber
);

} // namespace gods_eye::protocol
