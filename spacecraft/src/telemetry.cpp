
#include "telemetry.hpp"

#include <chrono>
#include <cmath>
#include <ctime>
#include <iomanip>
#include <sstream>
#include <stdexcept>

namespace gods_eye {

bool Telemetry::isValid() const {
    const bool validType =
        object_type == ObjectType::Satellite ||
        object_type == ObjectType::Aircraft ||
        object_type == ObjectType::Ship;

    return !object_id.empty() &&
           object_id.size() <= 128 &&
           validType &&
           !timestamp.empty() &&
           std::isfinite(latitude) &&
           std::isfinite(longitude) &&
           std::isfinite(altitude_m) &&
           std::isfinite(speed_mps) &&
           std::isfinite(heading_deg) &&
           latitude >= -90.0 &&
           latitude <= 90.0 &&
           longitude >= -180.0 &&
           longitude <= 180.0 &&
           speed_mps >= 0.0 &&
           heading_deg >= 0.0 &&
           heading_deg < 360.0;
}

std::string objectTypeToString(ObjectType type) {
    switch (type) {
        case ObjectType::Satellite:
            return "satellite";

        case ObjectType::Aircraft:
            return "aircraft";

        case ObjectType::Ship:
            return "ship";
    }

    throw std::invalid_argument("Invalid object type");
}

std::string generateTimestamp() {
    const auto now = std::chrono::system_clock::now();

    const std::time_t time =
        std::chrono::system_clock::to_time_t(now);

    std::tm utcTime{};

#ifdef _WIN32
    if (gmtime_s(&utcTime, &time) != 0) {
        throw std::runtime_error("UTC conversion failed");
    }
#else
    if (gmtime_r(&time, &utcTime) == nullptr) {
        throw std::runtime_error("UTC conversion failed");
    }
#endif

    std::ostringstream stream;

    stream << std::put_time(
        &utcTime,
        "%Y-%m-%dT%H:%M:%SZ"
    );

    return stream.str();
}

}
