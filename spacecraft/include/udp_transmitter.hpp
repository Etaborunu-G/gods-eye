
#pragma once

#include "protocol.hpp"

#include <cstdint>
#include <memory>
#include <string>

namespace gods_eye {

class UdpTransmitter {
public:
    explicit UdpTransmitter(
        const std::string& host = "127.0.0.1",
        std::uint16_t port = 5005
    );

    ~UdpTransmitter();

    UdpTransmitter(const UdpTransmitter&) = delete;

    UdpTransmitter& operator=(
        const UdpTransmitter&
    ) = delete;

    void send(const Telemetry& telemetry);

    [[nodiscard]] std::uint64_t
    getPacketsSent() const noexcept;

private:
    class Impl;

    std::unique_ptr<Impl> impl_;

    std::uint64_t sequenceNumber_ = 0;
    std::uint64_t packetsSent_ = 0;
};

} // namespace gods_eye
