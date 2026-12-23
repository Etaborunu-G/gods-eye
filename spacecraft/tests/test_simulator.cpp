
#include "simulator.hpp"
#include "config.hpp"

#include <iostream>
#include <cmath>
#include <set>
#include <limits>
#include <stdexcept>
#include <string>

using gods_eye::Simulator;
using gods_eye::SimulationConfig;
using gods_eye::ObjectType;

void check(bool condition, const std::string& message) {
    if (!condition) {
        throw std::runtime_error(message);
    }

    std::cout << "[PASS] " << message << '\n';
}

int main() {
    try {
        SimulationConfig config;

        config.satellite_count = 10;
        config.aircraft_count = 20;
        config.ship_count = 15;
        config.random_seed = 42;

        check(config.isValid(), "Valid configuration");

        Simulator simulator(config);
        simulator.initialize();

        check(
            simulator.getObjects().size() == 45,
            "Correct total object count"
        );

        int satellites = 0;
        int aircraft = 0;
        int ships = 0;

        bool allValid = true;
        std::set<std::string> objectIds;

        for (const auto& object : simulator.getObjects()) {
            allValid = allValid && object.isValid();

            objectIds.insert(object.object_id);

            switch (object.object_type) {
                case ObjectType::Satellite:
                    ++satellites;
                    break;

                case ObjectType::Aircraft:
                    ++aircraft;
                    break;

                case ObjectType::Ship:
                    ++ships;
                    break;
            }
        }

        check(satellites == 10, "Correct satellite count");
        check(aircraft == 20, "Correct aircraft count");
        check(ships == 15, "Correct ship count");

        check(allValid, "All generated telemetry is valid");

        check(
            objectIds.size() == 45,
            "All object IDs are unique"
        );

        const auto previousObjects = simulator.getObjects();

        simulator.update(1.0);

        bool allMoved = true;
        bool allUpdatedValid = true;
        bool idsUnchanged = true;

        for (std::size_t i = 0;
             i < previousObjects.size(); ++i) {

            const auto& before = previousObjects[i];
            const auto& after = simulator.getObjects()[i];

            const bool moved =
                before.latitude != after.latitude ||
                before.longitude != after.longitude;

            allMoved = allMoved && moved;

            allUpdatedValid =
                allUpdatedValid && after.isValid();

            idsUnchanged =
                idsUnchanged &&
                before.object_id == after.object_id;
        }

        check(allMoved, "All objects moved after update");

        check(
            allUpdatedValid,
            "Updated telemetry remains valid"
        );

        check(idsUnchanged, "Object IDs remain unchanged");

        // Test reproducibility
        Simulator secondSimulator(config);
        secondSimulator.initialize();

        bool reproducible = true;

        for (std::size_t i = 0;
             i < previousObjects.size(); ++i) {

            const auto& first = previousObjects[i];
            const auto& second =
                secondSimulator.getObjects()[i];

            reproducible = reproducible &&
                first.latitude == second.latitude &&
                first.longitude == second.longitude &&
                first.altitude_m == second.altitude_m &&
                first.speed_mps == second.speed_mps &&
                first.heading_deg == second.heading_deg;
        }

        check(reproducible, "Random seed reproducibility");

        // Test repeated initialization
        simulator.initialize();

        check(
            simulator.getObjects().size() == 45,
            "Repeated initialization does not duplicate objects"
        );

        // Test invalid time steps
        bool negativeTimeRejected = false;

        try {
            simulator.update(-1.0);
        } catch (const std::invalid_argument&) {
            negativeTimeRejected = true;
        }

        check(
            negativeTimeRejected,
            "Negative time step rejected"
        );

        bool nanTimeRejected = false;

        try {
            simulator.update(
                std::numeric_limits<double>::quiet_NaN()
            );
        } catch (const std::invalid_argument&) {
            nanTimeRejected = true;
        }

        check(nanTimeRejected, "NaN time step rejected");

        // Test repeated movement
        for (int i = 0; i < 100; ++i) {
            simulator.update(60.0);
        }

        bool repeatedUpdatesValid = true;

        for (const auto& object : simulator.getObjects()) {
            repeatedUpdatesValid =
                repeatedUpdatesValid && object.isValid();
        }

        check(
            repeatedUpdatesValid,
            "Telemetry valid after 100 updates"
        );

        // Test invalid configuration
        SimulationConfig invalidConfig = config;
        invalidConfig.satellite_count = -1;

        check(
            !invalidConfig.isValid(),
            "Negative object count rejected"
        );

        invalidConfig = config;
        invalidConfig.update_interval_ms = 0;

        check(
            !invalidConfig.isValid(),
            "Invalid update interval rejected"
        );

        // Large-scale simulation test
        SimulationConfig largeConfig;

        largeConfig.satellite_count = 2000;
        largeConfig.aircraft_count = 5000;
        largeConfig.ship_count = 3000;

        Simulator largeSimulator(largeConfig);
        largeSimulator.initialize();

        check(
            largeSimulator.getObjects().size() == 10000,
            "10,000 objects initialized successfully"
        );

        largeSimulator.update(1.0);

        bool largeSimulationValid = true;

        for (const auto& object : largeSimulator.getObjects()) {
            largeSimulationValid =
                largeSimulationValid && object.isValid();
        }

        check(
            largeSimulationValid,
            "10,000 objects updated successfully"
        );

        std::cout << "\nAll simulator tests passed.\n";

        return 0;

    } catch (const std::exception& error) {
        std::cerr << "[FAIL] " << error.what() << '\n';
        return 1;
    }
}
