
#include "udp_transmitter.hpp"
#include "protocol.hpp"

#include <utility>
#include <boost/asio.hpp>

#include <array>
#include <chrono>
#include <cstdint>
#include <iostream>
#include <stdexcept>
#include <string>
#include <thread>

using namespace gods_eye;
using boost::asio::ip::udp;

namespace {

int testsPassed = 0;

void check(
    bool condition,
    const std::string& name
) {
    if (!condition) {
        throw std::runtime_error("FAIL: " + name);
    }

    ++testsPassed;

    std::cout << "PASS: " << name << '\n';
}

Telemetry createTelemetry() {
    Telemetry telemetry;

    telemetry.object_id = "SAT-001";
    telemetry.object_type = ObjectType::Satellite;
    telemetry.timestamp = "2026-01-01T00:00:00Z";
    telemetry.latitude = 45.0;
    telemetry.longitude = -78.0;
    telemetry.altitude_m = 400000.0;
    telemetry.speed_mps = 7500.0;
    telemetry.heading_deg = 90.0;

    return telemetry;
}

protocol::ByteBuffer receivePacket(
    udp::socket& socket
) {
    std::array<std::uint8_t, 2048> buffer{};

    udp::endpoint sender;

    const auto deadline =
        std::chrono::steady_clock::now()
        + std::chrono::seconds(2);

    while (
        std::chrono::steady_clock::now() < deadline
    ) {
        boost::system::error_code error;

        const auto bytesReceived =
            socket.receive_from(
                boost::asio::buffer(buffer),
                sender,
                0,
                error
            );

        if (!error) {
            return protocol::ByteBuffer(
                buffer.begin(),
                buffer.begin() + bytesReceived
            );
        }

        if (
            error != boost::asio::error::would_block &&
            error != boost::asio::error::try_again
        ) {
            throw boost::system::system_error(error);
        }

        std::this_thread::sleep_for(
            std::chrono::milliseconds(5)
        );
    }

    throw std::runtime_error(
        "Timed out waiting for UDP packet"
    );
}

bool destinationRejected(
    const std::string& host,
    std::uint16_t port
) {
    try {
        UdpTransmitter transmitter(host, port);
        return false;
    } catch (const std::invalid_argument&) {
        return true;
    }
}

} // anonymous namespace

int main() {
    try {
        boost::asio::io_context ioContext;

        // Bind to an available local port.
        udp::socket receiver(
            ioContext,
            udp::endpoint(
                boost::asio::ip::address_v4::loopback(),
                0
            )
        );

        receiver.non_blocking(true);

        const auto port =
            receiver.local_endpoint().port();

        check(
            port != 0,
            "Operating system assigned test port"
        );

        UdpTransmitter transmitter(
            "127.0.0.1",
            port
        );

        check(
            transmitter.getPacketsSent() == 0,
            "Initial packet counter"
        );

        const auto telemetry = createTelemetry();

        // First packet.
        transmitter.send(telemetry);

        const auto firstPacket =
            receivePacket(receiver);

        check(
            firstPacket.size() == 72,
            "Received correct datagram size"
        );

        check(
            firstPacket ==
                protocol::serializeTelemetry(
                    telemetry, 0
                ),
            "First packet binary contents"
        );

        check(
            transmitter.getPacketsSent() == 1,
            "Packet counter after first transmission"
        );

        // Second packet.
        transmitter.send(telemetry);

        const auto secondPacket =
            receivePacket(receiver);

        check(
            secondPacket ==
                protocol::serializeTelemetry(
                    telemetry, 1
                ),
            "Second packet sequence number"
        );

        check(
            transmitter.getPacketsSent() == 2,
            "Packet counter after second transmission"
        );

        // Different object type.
        auto aircraft = telemetry;

        aircraft.object_id = "AIR-001";
        aircraft.object_type = ObjectType::Aircraft;
        aircraft.altitude_m = 10000.0;
        aircraft.speed_mps = 250.0;

        transmitter.send(aircraft);

        check(
            receivePacket(receiver) ==
                protocol::serializeTelemetry(
                    aircraft, 2
                ),
            "Aircraft datagram transmission"
        );

        // Invalid telemetry must not be transmitted.
        auto invalid = telemetry;
        invalid.latitude = 100.0;

        bool rejected = false;

        try {
            transmitter.send(invalid);
        } catch (const std::invalid_argument&) {
            rejected = true;
        }

        check(
            rejected,
            "Invalid telemetry rejected"
        );

        check(
            transmitter.getPacketsSent() == 3,
            "Rejected packet does not increment counter"
        );

        // Verify sequence continuity after rejection.
        transmitter.send(telemetry);

        check(
            receivePacket(receiver) ==
                protocol::serializeTelemetry(
                    telemetry, 3
                ),
            "Sequence preserved after rejection"
        );

        check(
            transmitter.getPacketsSent() == 4,
            "Final successful transmission count"
        );

        // Security boundary.
        check(
            destinationRejected(
                "192.0.2.1", 5005
            ),
            "Non-loopback destination rejected"
        );

        check(
            destinationRejected(
                "0.0.0.0", 5005
            ),
            "Unspecified destination rejected"
        );

        check(
            destinationRejected(
                "127.0.0.1", 0
            ),
            "Invalid destination port rejected"
        );

        // New transmitter starts a new sequence.
        UdpTransmitter restarted(
            "127.0.0.1",
            port
        );

        check(
            restarted.getPacketsSent() == 0,
            "New transmitter resets packet counter"
        );

        restarted.send(telemetry);

        check(
            receivePacket(receiver) ==
                protocol::serializeTelemetry(
                    telemetry, 0
                ),
            "New transmitter resets sequence number"
        );

        std::cout << "\nAll "
                  << testsPassed
                  << " UDP transmitter checks passed.\n";

        return 0;

    } catch (const std::exception& error) {
        std::cerr << error.what() << '\n';
        return 1;
    }
}
