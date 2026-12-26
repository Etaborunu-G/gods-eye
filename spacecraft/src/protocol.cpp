
#include "protocol.hpp"

#include <algorithm>
#include <bit>
#include <chrono>
#include <iomanip>
#include <limits>
#include <sstream>
#include <stdexcept>
#include <string>

namespace gods_eye::protocol {

namespace {

static_assert(sizeof(double) == 8);
static_assert(std::numeric_limits<double>::is_iec559);

void appendUint8(
    ByteBuffer& buffer,
    std::uint8_t value
) {
    buffer.push_back(value);
}

void appendUint16(
    ByteBuffer& buffer,
    std::uint16_t value
) {
    buffer.push_back(
        static_cast<std::uint8_t>(value >> 8)
    );

    buffer.push_back(
        static_cast<std::uint8_t>(value & 0xFF)
    );
}

void appendUint32(
    ByteBuffer& buffer,
    std::uint32_t value
) {
    for (int shift = 24; shift >= 0; shift -= 8) {
        buffer.push_back(
            static_cast<std::uint8_t>(
                (value >> shift) & 0xFF
            )
        );
    }
}

void appendUint64(
    ByteBuffer& buffer,
    std::uint64_t value
) {
    for (int shift = 56; shift >= 0; shift -= 8) {
        buffer.push_back(
            static_cast<std::uint8_t>(
                (value >> shift) & 0xFF
            )
        );
    }
}

void appendDouble(
    ByteBuffer& buffer,
    double value
) {
    const auto bits =
        std::bit_cast<std::uint64_t>(value);

    appendUint64(buffer, bits);
}

WireObjectType toWireObjectType(ObjectType type) {
    switch (type) {
        case ObjectType::Satellite:
            return WireObjectType::Satellite;

        case ObjectType::Aircraft:
            return WireObjectType::Aircraft;

        case ObjectType::Ship:
            return WireObjectType::Ship;

        default:
            throw std::invalid_argument(
                "Unsupported object type"
            );
    }
}

std::uint64_t timestampToMilliseconds(
    const std::string& timestamp
) {
    using namespace std::chrono;

    if (timestamp.size() != 20 ||
        timestamp[4] != '-' ||
        timestamp[7] != '-' ||
        timestamp[10] != 'T' ||
        timestamp[13] != ':' ||
        timestamp[16] != ':' ||
        timestamp[19] != 'Z') {
        throw std::invalid_argument(
            "Invalid UTC timestamp format"
        );
    }

    for (std::size_t i = 0; i < timestamp.size(); ++i) {
        if (i == 4 || i == 7 || i == 10 ||
            i == 13 || i == 16 || i == 19) {
            continue;
        }

        if (timestamp[i] < '0' || timestamp[i] > '9') {
            throw std::invalid_argument(
                "Invalid timestamp digit"
            );
        }
    }

    const int yearValue =
        std::stoi(timestamp.substr(0, 4));

    const unsigned monthValue =
        std::stoul(timestamp.substr(5, 2));

    const unsigned dayValue =
        std::stoul(timestamp.substr(8, 2));

    const int hourValue =
        std::stoi(timestamp.substr(11, 2));

    const int minuteValue =
        std::stoi(timestamp.substr(14, 2));

    const int secondValue =
        std::stoi(timestamp.substr(17, 2));

    const year_month_day date{
        year{yearValue},
        month{monthValue},
        day{dayValue}
    };

    if (!date.ok() ||
        yearValue < 1970 ||
        hourValue > 23 ||
        minuteValue > 59 ||
        secondValue > 59) {
        throw std::invalid_argument(
            "Invalid timestamp value"
        );
    }

    const auto timePoint =
        sys_days{date}
        + hours{hourValue}
        + minutes{minuteValue}
        + seconds{secondValue};

    return static_cast<std::uint64_t>(
        duration_cast<milliseconds>(
            timePoint.time_since_epoch()
        ).count()
    );
}

bool isValidObjectId(const std::string& id) {
    if (id.empty() ||
        id.size() > MAX_OBJECT_ID_LENGTH) {
        return false;
    }

    // The current simulator generates printable ASCII IDs.
    // ASCII is a valid subset of UTF-8.
    bool hasNonSpace = false;

    for (unsigned char character : id) {
        if (character < 0x20 || character > 0x7E) {
            return false;
        }

        if (character != ' ') {
            hasNonSpace = true;
        }
    }

    return hasNonSpace;
}

} // anonymous namespace

ByteBuffer serializeTelemetry(
    const Telemetry& telemetry,
    std::uint64_t sequenceNumber
) {
    if (!telemetry.isValid()) {
        throw std::invalid_argument(
            "Cannot serialize invalid telemetry"
        );
    }

    if (!isValidObjectId(telemetry.object_id)) {
        throw std::invalid_argument(
            "Invalid object identifier"
        );
    }

    const auto wireType =
        toWireObjectType(telemetry.object_type);

    const auto timestamp =
        timestampToMilliseconds(telemetry.timestamp);

    const auto payloadLength =
        static_cast<std::uint16_t>(
            FIXED_PAYLOAD_SIZE
            + telemetry.object_id.size()
        );

    ByteBuffer buffer;

    buffer.reserve(
        HEADER_SIZE + payloadLength
    );

    // Packet header
    appendUint32(buffer, MAGIC_NUMBER);
    appendUint8(buffer, PROTOCOL_VERSION);

    appendUint8(
        buffer,
        static_cast<std::uint8_t>(wireType)
    );

    appendUint16(buffer, payloadLength);
    appendUint64(buffer, sequenceNumber);

    // Telemetry payload
    appendUint64(buffer, timestamp);
    appendDouble(buffer, telemetry.latitude);
    appendDouble(buffer, telemetry.longitude);
    appendDouble(buffer, telemetry.altitude_m);
    appendDouble(buffer, telemetry.speed_mps);
    appendDouble(buffer, telemetry.heading_deg);

    appendUint8(
        buffer,
        static_cast<std::uint8_t>(
            telemetry.object_id.size()
        )
    );

    buffer.insert(
        buffer.end(),
        telemetry.object_id.begin(),
        telemetry.object_id.end()
    );

    return buffer;
}

} // namespace gods_eye::protocol
