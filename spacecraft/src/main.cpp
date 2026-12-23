
#include "config.hpp"
#include "simulator.hpp"
#include "telemetry.hpp"

#include <iostream>
#include <iomanip>
#include <chrono>
#include <thread>
#include <exception>
#include <string>

int main(int argc, char* argv[]) {
    try {
        const std::string configPath =
            argc > 1 ? argv[1] : "config/simulation.json";

        const gods_eye::SimulationConfig config =
            gods_eye::loadConfig(configPath);

        gods_eye::Simulator simulator(config);

        simulator.initialize();

        const auto interval =
            std::chrono::milliseconds(
                config.update_interval_ms
            );

        const double deltaTimeSeconds =
            config.update_interval_ms / 1000.0;

        std::cout << "====================================\n";
        std::cout << "    GOD'S EYE TELEMETRY SIMULATOR\n";
        std::cout << "====================================\n";

        std::cout << "Satellites: "
                  << config.satellite_count << '\n';

        std::cout << "Aircraft: "
                  << config.aircraft_count << '\n';

        std::cout << "Ships: "
                  << config.ship_count << '\n';

        std::cout << "Total objects: "
                  << simulator.getObjects().size() << '\n';

        std::cout << "Update interval: "
                  << config.update_interval_ms << " ms\n";

        std::cout << "Press Ctrl+C to stop.\n\n";

        std::cout << std::fixed << std::setprecision(4);

        auto nextUpdate = std::chrono::steady_clock::now();

        while (true) {
            std::cout << "\n--- TELEMETRY UPDATE ---\n";

            for (const auto& object : simulator.getObjects()) {
                if (!object.isValid()) {
                    std::cerr << "Invalid telemetry: "
                              << object.object_id << '\n';

                    continue;
                }

                std::cout
                    << object.timestamp << " | "
                    << object.object_id << " | "
                    << gods_eye::objectTypeToString(
                        object.object_type
                    )
                    << " | Lat: " << object.latitude
                    << " | Lon: " << object.longitude
                    << " | Alt: " << object.altitude_m << " m"
                    << " | Speed: " << object.speed_mps << " m/s"
                    << " | Heading: " << object.heading_deg
                    << " deg\n";
            }

            nextUpdate += interval;

            std::this_thread::sleep_until(nextUpdate);

            simulator.update(deltaTimeSeconds);
        }

    } catch (const std::exception& error) {
        std::cerr << "Simulator error: "
                  << error.what() << '\n';

        return 1;
    }

    return 0;
}
