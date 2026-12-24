
#include "protocol.hpp"

#include <algorithm>
#include <cstdint>
#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>
#include <fstream>
#include <iomanip>
#include <sstream>
#include <nlohmann/json.hpp>

using namespace gods_eye;
using namespace gods_eye::protocol;

namespace {

int testsPassed = 0;

void check(bool condition, const std::string& name) {
    if (!condition) {
        throw std::runtime_error("FAIL: " + name);
    }

    ++testsPassed;
    std::cout << "PASS: " << name << '\n';
}

Telemetry createTelemetry() {
    Telemetry telemetry;

    telemetry.object_id = "SAT-001";
    telemetry.object_type = ObjectType::Satellite;
    telemetry.timestamp = "2026-01-01T00:00:00Z";
    telemetry.latitude = 45.0;
    telemetry.longitude = -78.0;
    telemetry.altitude_m = 400000.0;
    telemetry.speed_mps = 7500.0;
    telemetry.heading_deg = 90.0;

    return telemetry;
}

std::uint64_t readUint64(
    const ByteBuffer& buffer,
    std::size_t offset
) {
    std::uint64_t value = 0;

    for (std::size_t i = 0; i < 8; ++i) {
        value = (value << 8) | buffer.at(offset + i);
    }

    return value;
}

bool serializationRejected(const Telemetry& telemetry) {
    try {
        (void)serializeTelemetry(telemetry, 0);
        return false;
    } catch (const std::invalid_argument&) {
        return true;
    }
}


void testSharedVector() {
    std::ifstream file(TELEMETRY_VECTOR_PATH);

    if (!file.is_open()) {
        throw std::runtime_error(
            "Unable to open shared test vector"
        );
    }

    nlohmann::json data;
    file >> data;

    const auto& vector = data.at("vectors").at(0);
    const auto& values = vector.at("telemetry");

    Telemetry telemetry;

    telemetry.object_id =
        values.at("object_id").get<std::string>();

    const auto type =
        values.at("object_type").get<std::string>();

    if (type == "satellite") {
        telemetry.object_type = ObjectType::Satellite;
    } else if (type == "aircraft") {
        telemetry.object_type = ObjectType::Aircraft;
    } else if (type == "ship") {
        telemetry.object_type = ObjectType::Ship;
    } else {
        throw std::runtime_error(
            "Invalid test vector object type"
        );
    }

    telemetry.timestamp =
        values.at("timestamp").get<std::string>();

    telemetry.latitude =
        values.at("latitude").get<double>();

    telemetry.longitude =
        values.at("longitude").get<double>();

    telemetry.altitude_m =
        values.at("altitude_m").get<double>();

    telemetry.speed_mps =
        values.at("speed_mps").get<double>();

    telemetry.heading_deg =
        values.at("heading_deg").get<double>();

    const auto sequenceNumber =
        vector.at("sequence_number")
            .get<std::uint64_t>();

    const auto packet = serializeTelemetry(
        telemetry,
        sequenceNumber
    );

    std::ostringstream hex;

    hex << std::hex << std::setfill('0');

    for (const auto byte : packet) {
        hex << std::setw(2)
            << static_cast<unsigned int>(byte);
    }

    check(
        packet.size() ==
            vector.at("expected_packet_size")
                .get<std::size_t>(),
        "Shared vector packet size"
    );

    check(
        hex.str() ==
            vector.at("expected_hex")
                .get<std::string>(),
        "Shared vector binary compatibility"
    );
}
} // anonymous namespace

int main() {
    try {
        const auto telemetry = createTelemetry();

        const auto packet = serializeTelemetry(
            telemetry,
            0x0102030405060708ULL
        );

        // Packet size
        check(
            packet.size() == 72,
            "Standard packet size"
        );

        // Magic number
        check(
            packet[0] == 0x47 &&
            packet[1] == 0x4F &&
            packet[2] == 0x44 &&
            packet[3] == 0x53,
            "Magic number GODS"
        );

        // Protocol version
        check(
            packet[4] == 1,
            "Protocol version"
        );

        // Object type
        check(
            packet[5] == 1,
            "Satellite wire type"
        );

        // Payload length
        check(
            packet[6] == 0x00 &&
            packet[7] == 0x38,
            "Payload length encoding"
        );

        // Sequence number
        check(
            readUint64(packet, 8) ==
                0x0102030405060708ULL,
            "Sequence number big-endian encoding"
        );

        // Timestamp
        check(
            readUint64(packet, 16) ==
                1767225600000ULL,
            "Unix timestamp in milliseconds"
        );

        // Floating-point encoding
        check(
            readUint64(packet, 24) ==
                0x4046800000000000ULL,
            "Latitude IEEE 754 encoding"
        );

        check(
            readUint64(packet, 32) ==
                0xC053800000000000ULL,
            "Longitude IEEE 754 encoding"
        );

        check(
            readUint64(packet, 40) ==
                0x41186A0000000000ULL,
            "Altitude IEEE 754 encoding"
        );

        check(
            readUint64(packet, 48) ==
                0x40BD4C0000000000ULL,
            "Speed IEEE 754 encoding"
        );

        check(
            readUint64(packet, 56) ==
                0x4056800000000000ULL,
            "Heading IEEE 754 encoding"
        );

        // Object identifier
        check(
            packet[64] == 7,
            "Object ID length"
        );

        const std::string decodedId(
            packet.begin() + 65,
            packet.end()
        );

        check(
            decodedId == "SAT-001",
            "Object ID contents"
        );

        // Additional object types
        auto aircraft = telemetry;
        aircraft.object_type = ObjectType::Aircraft;

        check(
            serializeTelemetry(aircraft, 0)[5] == 2,
            "Aircraft wire type"
        );

        auto ship = telemetry;
        ship.object_type = ObjectType::Ship;

        check(
            serializeTelemetry(ship, 0)[5] == 3,
            "Ship wire type"
        );

        // Minimum packet size
        auto minimum = telemetry;
        minimum.object_id = "A";

        check(
            serializeTelemetry(minimum, 0).size()
                == MIN_PACKET_SIZE,
            "Minimum packet size"
        );

        // Maximum packet size
        auto maximum = telemetry;
        maximum.object_id = std::string(128, 'A');

        check(
            serializeTelemetry(maximum, 0).size()
                == MAX_PACKET_SIZE,
            "Maximum packet size"
        );

        // Sequence boundaries
        check(
            readUint64(
                serializeTelemetry(telemetry, 0), 8
            ) == 0,
            "Zero sequence number"
        );

        const auto maxSequence =
            std::numeric_limits<std::uint64_t>::max();

        check(
            readUint64(
                serializeTelemetry(
                    telemetry, maxSequence
                ), 8
            ) == maxSequence,
            "Maximum sequence number"
        );

        // Deterministic serialization
        check(
            serializeTelemetry(telemetry, 42) ==
            serializeTelemetry(telemetry, 42),
            "Deterministic serialization"
        );

        // Invalid telemetry
        auto invalid = telemetry;
        invalid.object_id = "";

        check(
            serializationRejected(invalid),
            "Reject empty object ID"
        );

        invalid = telemetry;
        invalid.object_id = "   ";

        check(
            serializationRejected(invalid),
            "Reject whitespace-only object ID"
        );

        invalid = telemetry;
        invalid.object_id = std::string(129, 'A');

        check(
            serializationRejected(invalid),
            "Reject oversized object ID"
        );

        invalid = telemetry;
        invalid.latitude = 91.0;

        check(
            serializationRejected(invalid),
            "Reject invalid latitude"
        );

        invalid = telemetry;
        invalid.longitude = -181.0;

        check(
            serializationRejected(invalid),
            "Reject invalid longitude"
        );

        invalid = telemetry;
        invalid.speed_mps = -1.0;

        check(
            serializationRejected(invalid),
            "Reject negative speed"
        );

        invalid = telemetry;
        invalid.heading_deg = 360.0;

        check(
            serializationRejected(invalid),
            "Reject invalid heading"
        );

        invalid = telemetry;
        invalid.altitude_m =
            std::numeric_limits<double>::infinity();

        check(
            serializationRejected(invalid),
            "Reject infinite altitude"
        );

        invalid = telemetry;
        invalid.latitude =
            std::numeric_limits<double>::quiet_NaN();

        check(
            serializationRejected(invalid),
            "Reject NaN latitude"
        );

        invalid = telemetry;
        invalid.timestamp = "invalid-timestamp";

        check(
            serializationRejected(invalid),
            "Reject malformed timestamp"
        );

        invalid = telemetry;
        invalid.timestamp = "2026-02-30T00:00:00Z";

        check(
            serializationRejected(invalid),
            "Reject invalid calendar date"
        );

        invalid = telemetry;
        invalid.timestamp = "2026-01-01T25:00:00Z";

        check(
            serializationRejected(invalid),
            "Reject invalid timestamp hour"
        );

        invalid = telemetry;
        invalid.object_type =
            static_cast<ObjectType>(99);

        check(
            serializationRejected(invalid),
            "Reject unsupported object type"
        );

        invalid = telemetry;
        invalid.timestamp = "1969-12-31T23:59:59Z";

        check(
            serializationRejected(invalid),
            "Reject pre-epoch timestamp"
        );

        testSharedVector();

        std::cout << "\nAll "
                  << testsPassed
                  << " protocol checks passed.\n";

        return 0;

    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
