
#include "config.hpp"
#include "simulator.hpp"
#include "telemetry.hpp"
#include "udp_transmitter.hpp"

#include <chrono>
#include <cstdint>
#include <exception>
#include <iostream>
#include <string>
#include <thread>

int main(int argc, char* argv[]) {
    try {
        const std::string configPath =
            argc > 1
                ? argv[1]
                : "config/simulation.json";

        const auto config =
            gods_eye::loadConfig(configPath);

        gods_eye::Simulator simulator(config);

        simulator.initialize();

        gods_eye::UdpTransmitter transmitter(
            "127.0.0.1",
            5005
        );

        const auto interval =
            std::chrono::milliseconds(
                config.update_interval_ms
            );

        const double deltaTimeSeconds =
            config.update_interval_ms / 1000.0;

        std::uint64_t transmissionFailures = 0;
        std::uint64_t cycleCount = 0;

        std::cout << "\n"
                  << "================================\n"
                  << "    GOD'S EYE TELEMETRY SIM\n"
                  << "================================\n";

        std::cout << "Satellites: "
                  << config.satellite_count << '\n';

        std::cout << "Aircraft: "
                  << config.aircraft_count << '\n';

        std::cout << "Ships: "
                  << config.ship_count << '\n';

        std::cout << "Total objects: "
                  << simulator.getObjects().size()
                  << '\n';

        std::cout << "Update interval: "
                  << config.update_interval_ms
                  << " ms\n";

        std::cout << "UDP destination: "
                  << "127.0.0.1:5005\n";

        std::cout << "Protocol version: 1\n";

        std::cout << "================================\n\n";

        auto nextUpdate =
            std::chrono::steady_clock::now();

        while (true) {
            ++cycleCount;

            std::uint64_t cyclePacketsSent = 0;

            for (
                const auto& telemetry :
                simulator.getObjects()
            ) {
                try {
                    transmitter.send(telemetry);

                    ++cyclePacketsSent;

                } catch (
                    const std::exception& error
                ) {
                    ++transmissionFailures;

                    std::cerr
                        << "Transmission failed for "
                        << telemetry.object_id
                        << ": "
                        << error.what()
                        << '\n';
                }
            }

            std::cout
                << "[" << gods_eye::generateTimestamp()
                << "] "
                << "Cycle: " << cycleCount
                << " | Objects: "
                << simulator.getObjects().size()
                << " | Sent: " << cyclePacketsSent
                << " | Total sent: "
                << transmitter.getPacketsSent()
                << " | Failures: "
                << transmissionFailures
                << '\n';

            nextUpdate += interval;

            std::this_thread::sleep_until(
                nextUpdate
            );

            simulator.update(deltaTimeSeconds);
        }

    } catch (const std::exception& error) {
        std::cerr
            << "Simulator error: "
            << error.what()
            << '\n';

        return 1;
    }

    return 0;
}
