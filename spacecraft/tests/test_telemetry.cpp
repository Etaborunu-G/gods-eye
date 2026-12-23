
#include "telemetry.hpp"

#include <iostream>
#include <limits>
#include <stdexcept>
#include <string>

using gods_eye::Telemetry;
using gods_eye::ObjectType;

void check(bool condition, const std::string& message) {
    if (!condition) {
        throw std::runtime_error(message);
    }

    std::cout << "[PASS] " << message << '\n';
}

Telemetry createValidTelemetry() {
    Telemetry object;

    object.object_id = "SAT-001";
    object.object_type = ObjectType::Satellite;
    object.timestamp = gods_eye::generateTimestamp();
    object.latitude = 43.8971;
    object.longitude = -78.8658;
    object.altitude_m = 550000.0;
    object.speed_mps = 7600.0;
    object.heading_deg = 90.0;

    return object;
}

int main() {
    try {
        Telemetry object = createValidTelemetry();

        check(object.isValid(), "Valid telemetry accepted");

        object.object_id = "";
        check(!object.isValid(), "Empty object ID rejected");

        object = createValidTelemetry();
        object.object_id = std::string(129, 'A');
        check(!object.isValid(), "Oversized object ID rejected");

        object = createValidTelemetry();
        object.latitude = 91.0;
        check(!object.isValid(), "Invalid latitude rejected");

        object = createValidTelemetry();
        object.longitude = -181.0;
        check(!object.isValid(), "Invalid longitude rejected");

        object = createValidTelemetry();
        object.speed_mps = -10.0;
        check(!object.isValid(), "Negative speed rejected");

        object = createValidTelemetry();
        object.heading_deg = 360.0;
        check(!object.isValid(), "Invalid heading rejected");

        object = createValidTelemetry();
        object.timestamp = "";
        check(!object.isValid(), "Empty timestamp rejected");

        object = createValidTelemetry();
        object.altitude_m =
            std::numeric_limits<double>::infinity();

        check(!object.isValid(), "Infinite altitude rejected");

        object = createValidTelemetry();
        object.latitude =
            std::numeric_limits<double>::quiet_NaN();

        check(!object.isValid(), "NaN latitude rejected");

        object = createValidTelemetry();
        object.object_type = static_cast<ObjectType>(99);
        check(!object.isValid(), "Invalid object type rejected");

        check(
            gods_eye::objectTypeToString(
                ObjectType::Satellite
            ) == "satellite",
            "Satellite type conversion"
        );

        check(
            gods_eye::objectTypeToString(
                ObjectType::Aircraft
            ) == "aircraft",
            "Aircraft type conversion"
        );

        check(
            gods_eye::objectTypeToString(
                ObjectType::Ship
            ) == "ship",
            "Ship type conversion"
        );

        const std::string timestamp =
            gods_eye::generateTimestamp();

        check(
            timestamp.size() == 20 &&
            timestamp[10] == 'T' &&
            timestamp.back() == 'Z',
            "UTC timestamp format"
        );

        std::cout << "\nAll telemetry tests passed.\n";

        return 0;

    } catch (const std::exception& error) {
        std::cerr << "[FAIL] " << error.what() << '\n';
        return 1;
    }
}
