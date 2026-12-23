
#include "config.hpp"

#include <fstream>
#include <stdexcept>
#include <nlohmann/json.hpp>

namespace gods_eye {

bool SimulationConfig::isValid() const {
    return satellite_count >= 0 &&
           satellite_count <= 10000 &&
           aircraft_count >= 0 &&
           aircraft_count <= 10000 &&
           ship_count >= 0 &&
           ship_count <= 10000 &&
           satellite_count + aircraft_count + ship_count > 0 &&
           satellite_count + aircraft_count + ship_count <= 10000 &&
           update_interval_ms >= 100 &&
           update_interval_ms <= 60000;
}

SimulationConfig loadConfig(const std::string& filePath) {
    std::ifstream file(filePath);

    if (!file.is_open()) {
        throw std::runtime_error(
            "Unable to open configuration file: " + filePath
        );
    }

    nlohmann::json data;
    file >> data;

    SimulationConfig config;

    config.satellite_count = data.value(
        "satellite_count", config.satellite_count
    );

    config.aircraft_count = data.value(
        "aircraft_count", config.aircraft_count
    );

    config.ship_count = data.value(
        "ship_count", config.ship_count
    );

    config.update_interval_ms = data.value(
        "update_interval_ms", config.update_interval_ms
    );

    config.random_seed = data.value(
        "random_seed", config.random_seed
    );

    if (!config.isValid()) {
        throw std::runtime_error(
            "Invalid simulation configuration"
        );
    }

    return config;
}

}
