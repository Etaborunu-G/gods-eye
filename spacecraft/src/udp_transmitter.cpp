
#include "udp_transmitter.hpp"

#include <utility>
#include <boost/asio.hpp>

#include <stdexcept>

namespace gods_eye {

using boost::asio::ip::udp;

class UdpTransmitter::Impl {
public:
    boost::asio::io_context ioContext;

    udp::socket socket;

    udp::endpoint endpoint;

    Impl(
        const std::string& host,
        std::uint16_t port
    )
        : socket(ioContext),
          endpoint(
              boost::asio::ip::make_address(host),
              port
          )
    {
        if (!endpoint.address().is_loopback()) {
            throw std::invalid_argument(
                "Only loopback destinations are supported"
            );
        }

        if (port == 0) {
            throw std::invalid_argument(
                "Invalid destination port"
            );
        }

        socket.open(endpoint.protocol());
    }
};

UdpTransmitter::UdpTransmitter(
    const std::string& host,
    std::uint16_t port
)
    : impl_(std::make_unique<Impl>(host, port))
{
}

UdpTransmitter::~UdpTransmitter() = default;

void UdpTransmitter::send(
    const Telemetry& telemetry
) {
    const auto packet =
        protocol::serializeTelemetry(
            telemetry,
            sequenceNumber_
        );

    const std::size_t bytesSent =
        impl_->socket.send_to(
            boost::asio::buffer(packet),
            impl_->endpoint
        );

    if (bytesSent != packet.size()) {
        throw std::runtime_error(
            "Incomplete UDP datagram transmission"
        );
    }

    ++sequenceNumber_;
    ++packetsSent_;
}

std::uint64_t
UdpTransmitter::getPacketsSent() const noexcept {
    return packetsSent_;
}

} // namespace gods_eye
