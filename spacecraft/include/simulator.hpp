
#pragma once

#include "telemetry.hpp"
#include "config.hpp"

#include <vector>
#include <random>

namespace gods_eye {

class Simulator {
public:
    explicit Simulator(const SimulationConfig& config);

    void initialize();
    void update(double deltaTimeSeconds);

    [[nodiscard]] const std::vector<Telemetry>&
    getObjects() const;

private:
    SimulationConfig config_;
    std::vector<Telemetry> objects_;
    std::mt19937 randomEngine_;

    Telemetry createObject(ObjectType type, int index);

    double randomDouble(double minimum, double maximum);

    void updatePosition(
        Telemetry& object,
        double deltaTimeSeconds
    );
};

}
