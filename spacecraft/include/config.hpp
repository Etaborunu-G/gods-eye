
#pragma once

#include <string>
#include <cstdint>

namespace gods_eye {

struct SimulationConfig {
    int satellite_count = 10;
    int aircraft_count = 20;
    int ship_count = 15;

    int update_interval_ms = 1000;

    std::uint32_t random_seed = 42;

    [[nodiscard]] bool isValid() const;
};

SimulationConfig loadConfig(const std::string& filePath);

}
