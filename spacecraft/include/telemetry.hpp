
#pragma once

#include <string>

namespace gods_eye {

enum class ObjectType {
    Satellite,
    Aircraft,
    Ship
};

struct Telemetry {
    std::string object_id;
    ObjectType object_type = ObjectType::Satellite;
    std::string timestamp;

    double latitude = 0.0;
    double longitude = 0.0;
    double altitude_m = 0.0;
    double speed_mps = 0.0;
    double heading_deg = 0.0;

    [[nodiscard]] bool isValid() const;
};

std::string objectTypeToString(ObjectType type);
std::string generateTimestamp();

}
