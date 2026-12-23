
#include "simulator.hpp"

#include <cmath>
#include <numbers>
#include <iomanip>
#include <sstream>
#include <algorithm>
#include <stdexcept>

namespace gods_eye {

namespace {

constexpr double EARTH_RADIUS_M = 6371000.0;
constexpr double PI = std::numbers::pi_v<double>;

double toRadians(double degrees) {
    return degrees * PI / 180.0;
}

double toDegrees(double radians) {
    return radians * 180.0 / PI;
}

}

Simulator::Simulator(const SimulationConfig& config)
    : config_(config),
      randomEngine_(config.random_seed) {

    if (!config_.isValid()) {
        throw std::invalid_argument(
            "Invalid simulation configuration"
        );
    }
}

void Simulator::initialize() {
    objects_.clear();
    randomEngine_.seed(config_.random_seed);

    objects_.reserve(
        config_.satellite_count +
        config_.aircraft_count +
        config_.ship_count
    );

    for (int i = 1; i <= config_.satellite_count; ++i) {
        objects_.push_back(
            createObject(ObjectType::Satellite, i)
        );
    }

    for (int i = 1; i <= config_.aircraft_count; ++i) {
        objects_.push_back(
            createObject(ObjectType::Aircraft, i)
        );
    }

    for (int i = 1; i <= config_.ship_count; ++i) {
        objects_.push_back(
            createObject(ObjectType::Ship, i)
        );
    }
}

double Simulator::randomDouble(
    double minimum,
    double maximum
) {
    std::uniform_real_distribution<double> distribution(
        minimum, maximum
    );

    return distribution(randomEngine_);
}

Telemetry Simulator::createObject(
    ObjectType type,
    int index
) {
    Telemetry object;

    object.object_type = type;
    object.timestamp = generateTimestamp();

    object.latitude = randomDouble(-80.0, 80.0);
    object.longitude = randomDouble(-180.0, 180.0);
    object.heading_deg = randomDouble(0.0, 360.0);

    std::string prefix;

    switch (type) {
        case ObjectType::Satellite:
            prefix = "SAT";
            object.altitude_m =
                randomDouble(400000.0, 1200000.0);
            object.speed_mps =
                randomDouble(7000.0, 7800.0);
            break;

        case ObjectType::Aircraft:
            prefix = "AIR";
            object.altitude_m =
                randomDouble(8000.0, 12000.0);
            object.speed_mps =
                randomDouble(200.0, 280.0);
            break;

        case ObjectType::Ship:
            prefix = "SHP";
            object.altitude_m = 0.0;
            object.speed_mps =
                randomDouble(5.0, 15.0);
            break;

        default:
            throw std::invalid_argument(
                "Invalid object type"
            );
    }

    std::ostringstream id;

    id << prefix << "-"
       << std::setw(3)
       << std::setfill('0')
       << index;

    object.object_id = id.str();

    return object;
}

void Simulator::update(double deltaTimeSeconds) {
    if (!std::isfinite(deltaTimeSeconds) ||
        deltaTimeSeconds < 0.0 ||
        deltaTimeSeconds > 86400.0) {

        throw std::invalid_argument(
            "Invalid simulation time step"
        );
    }

    const std::string timestamp = generateTimestamp();

    for (auto& object : objects_) {
        updatePosition(object, deltaTimeSeconds);
        object.timestamp = timestamp;
    }
}

void Simulator::updatePosition(
    Telemetry& object,
    double deltaTimeSeconds
) {
    const double distance =
        object.speed_mps * deltaTimeSeconds;

    const double radius =
        EARTH_RADIUS_M + object.altitude_m;

    const double angularDistance = distance / radius;

    const double latitude = toRadians(object.latitude);
    const double longitude = toRadians(object.longitude);
    const double heading = toRadians(object.heading_deg);

    const double sinLatitude =
        std::sin(latitude) * std::cos(angularDistance) +
        std::cos(latitude) * std::sin(angularDistance) *
        std::cos(heading);

    const double newLatitude = std::asin(
        std::clamp(sinLatitude, -1.0, 1.0)
    );

    const double newLongitude = longitude + std::atan2(
        std::sin(heading) *
        std::sin(angularDistance) *
        std::cos(latitude),

        std::cos(angularDistance) -
        std::sin(latitude) * std::sin(newLatitude)
    );

    object.latitude = toDegrees(newLatitude);

    object.longitude = std::remainder(
        toDegrees(newLongitude),
        360.0
    );
}

const std::vector<Telemetry>&
Simulator::getObjects() const {
    return objects_;
}

}
